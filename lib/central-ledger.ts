import type { Prisma } from "@prisma/client";
import { readWorkspace, writeWorkspace } from "./erp-workspace";
import { dayKey } from "./customer-reports-model";
import { cents } from "./checkout";
import { day } from "./central-model";

export async function receiveGroup(
  tx: Prisma.TransactionClient,
  shop: string,
  actor: string,
  id: string,
  form: FormData,
) {
  const now = new Date();
  const group = await tx.centralItem.findFirstOrThrow({ where: { shop, kind: "clubGroup", subject: id } });
  const members: string[] = JSON.parse(group.data).ids;
  const info = await tx.barberShop.findUniqueOrThrow({ where: { id: shop } });
  const ws = readWorkspace(info.enabledFeatures);
  const entries = [...new Set(form.getAll("bill").map(String))];
  const ref = String(form.get("reference") || "")
    .trim()
    .toUpperCase();
  if (
    form.get("verified") !== "on" ||
    ref.length < 5 ||
    ref.length > 120 ||
    !entries.length ||
    entries.length > 100
  )
    throw Error();
  const charges = ws.clubCharges.filter(
    (c) =>
      entries.includes(c.entryId) &&
      members.includes(c.memberId) &&
      ws.clubMembers.some((m) => m.id === c.memberId && m.customerId === c.customerId),
  );
  if (charges.length !== entries.length || entries.some((key) => !charges.some((c) => c.entryId === key)))
    throw Error();
  const bills = await tx.financialEntry.findMany({
    where: { id: { in: entries }, barberShopId: shop, type: "RECEIVABLE", status: "PENDING" },
  });
  const amount = bills.reduce((s, b) => s + cents(b.amount), 0);
  if (
    !amount ||
    amount !== cents(form.get("amount")) ||
    bills.length !== entries.length ||
    new Set(bills.map((b) => b.unitId)).size !== 1
  )
    throw Error();
  // Never settle an invoice manually while an external collection is in flight.
  const started = await tx.adminAuditLog.findFirst({
    where: {
      barberShopId: shop,
      action: "CLUB_CHECKOUT_STARTED",
      OR: entries.map((entryId) => ({ details: { path: ["entryId"], equals: entryId } })),
    },
  });
  if (started) throw Error();
  await tx.centralItem.create({
    data: {
      shop,
      actor,
      kind: "advanceReference",
      subject: ref,
      data: JSON.stringify({ group: id, entries, amount }),
    },
  });
  const updated = await tx.financialEntry.updateMany({
    where: { id: { in: entries }, barberShopId: shop, status: "PENDING" },
    data: { status: "PAID", paidAt: now },
  });
  if (updated.count !== entries.length) throw Error();
  const outstanding = await tx.financialEntry.findMany({
    where: {
      barberShopId: shop,
      type: "RECEIVABLE",
      status: "PENDING",
      dueDate: { lte: now },
      id: { in: ws.clubCharges.map((c) => c.entryId) },
    },
    select: { id: true },
  });
  for (const m of ws.clubMembers) {
    if (
      m.status === "PAST_DUE" &&
      !m.cancelEffectiveAt &&
      charges.some((c) => c.memberId === m.id) &&
      !ws.clubCharges.some((c) => c.memberId === m.id && outstanding.some((e) => e.id === c.entryId))
    )
      m.status = "ACTIVE";
  }
  await tx.barberShop.update({
    where: { id: shop },
    data: { enabledFeatures: writeWorkspace(info.enabledFeatures, ws) },
  });
  await tx.adminAuditLog.create({
    data: {
      barberShopId: shop,
      adminEmail: actor,
      action: "CLUB_GROUP_RECEIVED",
      details: { group: id, entries, amount },
    },
  });
}

export async function importBank(
  tx: Prisma.TransactionClient,
  shop: string,
  actor: string,
  form: FormData,
) {
  const raw = String(form.get("csv") || "").trim();
  const lines = raw.split(/\r?\n/);
  if (!raw || lines.length > 100 || raw.length > 20000 || form.get("verified") !== "on") throw Error();
  const unit = await tx.barberShopUnit.findFirstOrThrow({
    where: { id: String(form.get("unit")), barberShopId: shop, active: true },
  });
  const now = new Date();
  const ledger = await tx.financialEntry.findMany({
    where: {
      barberShopId: shop,
      unitId: unit.id,
      status: "PAID",
      paidAt: { gte: new Date(+now - 90 * day), lte: now },
    },
    select: { id: true, paidAt: true, amount: true, type: true },
  });
  const index = new Map<string, string[]>();
  for (const row of ledger) {
    const key = dayKey(row.paidAt!) + "/" + cents(row.amount) * (row.type === "PAYABLE" ? -1 : 1);
    index.set(key, [...(index.get(key) || []), row.id]);
  }
  const used = new Set<string>(),
    references = new Set<string>();
  const matches = lines.map((line) => {
    const [date, value, reference, ...extra] = line.trim().split(";"),
      ref = reference?.trim().toUpperCase();
    if (
      extra.length ||
      !ref ||
      !/^[A-Z0-9._:-]{4,100}$/.test(ref) ||
      !/^[-+]?\d{1,8}([,.]\d{1,2})?$/.test(value)
    )
      throw Error();
    const signed = cents(value.replace(/^[-+]/, "")) * (value.startsWith("-") ? -1 : 1);
    const items = index.get(date + "/" + signed);
    if (!signed || !items || items.length !== 1 || used.has(items[0]) || references.has(ref)) throw Error();
    used.add(items[0]);
    references.add(ref);
    return {
      shop,
      kind: "bankMatch",
      actor,
      subject: items[0],
      data: JSON.stringify({ date, ref, signed, unit: unit.id }),
    };
  });
  await tx.centralItem.createMany({
    data: [
      ...matches,
      ...matches.map((m) => ({
        ...m,
        kind: "bankReference",
        subject: unit.id + "/" + JSON.parse(m.data).ref,
        data: m.subject,
      })),
    ],
  });
}
