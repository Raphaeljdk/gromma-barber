"use server";
import { readWorkspace, writeWorkspace } from "@/lib/erp-workspace";

import { randomBytes, createHash, randomUUID } from "node:crypto";
import { context } from "@/lib/central";
import { prisma } from "@/lib/prisma";
import { safeUrl, day, homeArea } from "@/lib/central-model";
import { authenticateTenant } from "@/lib/tenant-auth";
import { redirect } from "next/navigation";
import { dayKey } from "@/lib/customer-reports-model";
import { readTotems } from "@/lib/totem-config";
import { book, accessTotem } from "@/lib/totem-booking";

export async function factor(tenant: string, password: string, enable: boolean) {
  const { session, shop, actor } = await context(tenant);
  if (session.type !== "TENANT" || !session.device || password.length > 128) return null;
  const user = await authenticateTenant(session.email, password);
  if (user?.userId !== actor) return null;
  const codes = Array.from({ length: 20 }, () => randomBytes(16).toString("hex"));
  const data = JSON.stringify(codes.map((c) => createHash("sha256").update(c).digest("hex")));
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ShopUser" WHERE id=${actor} FOR UPDATE`;
    const where = { shop, kind: "factor", subject: actor };
    if (enable)
      await tx.centralItem.upsert({
        where: { shop_kind_subject: where },
        create: { ...where, actor, data },
        update: { data },
      });
    else await tx.centralItem.deleteMany({ where });
    await tx.tenantDevice.updateMany({
      where: { userId: actor, id: { not: session.device } },
      data: { revoked: true },
    });
    await tx.adminAuditLog.create({
      data: {
        adminEmail: session.email,
        action: enable ? "FACTOR_ENABLED" : "FACTOR_DISABLED",
        barberShopId: shop,
      },
    });
  });
  return enable ? codes : [];
}
export async function save(tenant: string, form: FormData) {
  const { session, shop, actor, owner, pro, features } = await context(tenant);
  const field = (k: string) =>
    String(form.get(k) || "")
      .trim()
      .slice(0, 1000);
  const op = field("op"),
    id = field("id");
  let area = "seguranca",
    status = "salvo";
  const root = "/erp/" + encodeURIComponent(tenant) + "/central";
  try {
    await prisma.$transaction(
      async (tx) => {
        async function record(kind: string, subject: string, payload: object) {
          const key = { shop, kind, subject },
            data = JSON.stringify(payload);
          await tx.centralItem.upsert({
            where: { shop_kind_subject: key },
            create: { ...key, actor, data },
            update: { actor, data, created: new Date() },
          });
        }
        if (op === "home" && session.type === "TENANT") {
          area = homeArea(id, owner, pro) || "profissional";
          await record("preferences", actor, {
            home: homeArea(field("home"), owner, pro),
            private: field("private") === "on",
          });
        } else if (op === "revoke" && session.type === "TENANT" && id !== session.device) {
          await tx.tenantDevice.updateMany({ where: { userId: actor, id }, data: { revoked: true } });
        } else if (op === "leave") {
          area = "profissional";
          if (
            !/^\d{4}-\d\d-\d\d$/.test(id) ||
            id < dayKey(new Date()) ||
            new Date(id).toISOString().slice(0, 10) !== id
          )
            throw Error();
          await record("leave", actor + "/" + id, { date: id, note: field("note") });
        } else if (op === "answer") {
          area = "academy";
          const course = await tx.centralItem.findUniqueOrThrow({
            where: { shop_kind_subject: { shop, kind: "course", subject: id } },
          });
          if (JSON.parse(course.data).answer !== field("answer")) {
            status = "rever";
            return;
          }
          await record("pass", actor + "/" + id, { course: id });
        } else if (owner) {
          if (op === "group" || op === "ungroup") {
            area = "clube";
            if (op === "ungroup") {
              await tx.centralItem.delete({
                where: { shop_kind_subject: { shop, kind: "clubGroup", subject: id } },
              });
            } else {
              const mode = field("mode"),
                name = field("name"),
                ids = Array.from(new Set(form.getAll("members").map(String)));
              const shopData = await tx.barberShop.findUniqueOrThrow({
                where: { id: shop },
                select: { enabledFeatures: true },
              });
              const eligible = readWorkspace(shopData.enabledFeatures).clubMembers.filter(
                (m) => m.status === "ACTIVE" && ids.includes(m.id),
              );
              const existing = await tx.centralItem.findMany({ where: { shop, kind: "clubGroup" } });
              if (
                !name ||
                !["Familiar", "Empresarial"].includes(mode) ||
                ids.length < 2 ||
                eligible.length !== ids.length ||
                new Set(eligible.map((m) => m.customerId)).size !== ids.length ||
                existing.some((g) => ids.some((m) => JSON.parse(g.data).ids.includes(m)))
              )
                throw Error();
              await record("clubGroup", randomUUID(), { mode, name, ids });
            }
          } else if (op === "course") {
            area = "academy";
            const title = field("title"),
              question = field("question"),
              a = field("a"),
              b = field("b"),
              answer = field("answer");
            if (!title || !question || !a || !b || a === b || !["a", "b"].includes(answer)) throw Error();
            await record("course", randomUUID(), {
              title,
              question,
              a,
              b,
              answer,
              track: field("track"),
              manual: field("manual"),
              url: safeUrl(field("url")),
            });
          } else if (op === "profile") {
            area = "clientes";
            await tx.customer.findFirstOrThrow({ where: { id, barberShopId: shop }, select: { id: true } });
            await record("profile", id, { notes: field("notes"), photo: safeUrl(field("photo")) });
          } else if (op === "display" && pro) {
            area = "totem";
            await tx.barberShopUnit.findFirstOrThrow({
              where: { id, barberShopId: shop, active: true },
              select: { id: true },
            });
            await record("display", id, {
              media: field("media").split(/\r?\n/).map(safeUrl).filter(Boolean).slice(0, 6),
              headline: field("headline"),
              booking: safeUrl(field("booking")),
              club: safeUrl(field("club")),
              font: ["serif", "sans-serif", "monospace"].includes(field("font"))
                ? field("font")
                : "inherit",
            });
          } else if (op === "call" && pro) {
            area = "agenda";
            const a = await tx.appointment.findFirstOrThrow({
              where: { id, barberShopId: shop, status: "CHECKED_IN" },
            });
            if (dayKey(a.startsAt) !== dayKey(new Date())) throw Error();
            await record("call", a.unitId, { id });
          } else if (op === "fill" && pro && field("approved") === "on") {
            area = "agenda";
            const a = await tx.appointment.findFirstOrThrow({
              where: { id, barberShopId: shop, status: "CANCELED", startsAt: { gt: new Date() } },
            });
            const cfg = readTotems(features)[a.unitId];
            if (!cfg || !a.serviceId || !a.barberId) throw Error();
            const c = await accessTotem(tx, { tenant, unit: a.unitId, token: cfg.token });
            const w = c.ws.waitlist.find(
              (r) =>
                r.id === field("waiting") &&
                r.unitId === a.unitId &&
                r.requestedDate === dayKey(a.startsAt) &&
                (!r.serviceId || r.serviceId === a.serviceId) &&
                (!r.barberId || r.barberId === a.barberId),
            );
            if (!w) throw Error();
            const result = await book(tx, c, {
              day: w.requestedDate,
              time: new Date(+a.startsAt - 10800000).toISOString().slice(11, 16),
              serviceId: a.serviceId,
              barberId: a.barberId,
              identity: {
                name: w.customerName,
                phone: w.phone,
                cpf: "",
                email: "",
                birthDate: "",
                mode: "existing",
              },
            });
            await tx.appointment.update({
              where: { id: result.code },
              data: { source: "ERP", notes: "Encaixe confirmado da lista de espera" },
            });
            c.ws.waitlist = c.ws.waitlist.filter((r) => r.id !== w.id);
            await tx.barberShop.update({
              where: { id: shop },
              data: { enabledFeatures: writeWorkspace(c.shop.enabledFeatures, c.ws) },
            });
          } else if (op === "repeat" && pro) {
            area = "agenda";
            const a = await tx.appointment.findFirstOrThrow({
              where: { id, barberShopId: shop, status: { in: ["CONFIRMED", "SCHEDULED", "COMPLETED"] } },
              include: { customer: true },
            });
            const n = Number(field("count")),
              cfg = readTotems(features)[a.unitId],
              client = a.customer;
            if (
              !cfg ||
              !client ||
              client.barberShopId !== shop ||
              !a.serviceId ||
              !a.barberId ||
              ![1, 2, 3, 4].includes(n)
            )
              throw Error();
            const c = await accessTotem(tx, { tenant, unit: a.unitId, token: cfg.token });
            for (let i = 1; i <= n; i++) {
              const dt = new Date(a.startsAt.getTime() + 7 * i * day);
              const result = await book(tx, c, {
                day: dayKey(dt),
                time: new Date(dt.getTime() - 10800000).toISOString().slice(11, 16),
                serviceId: a.serviceId,
                barberId: a.barberId,
                identity: {
                  name: client.name,
                  phone: client.phone || client.whatsapp || "",
                  cpf: client.cpf || "",
                  email: "",
                  birthDate: "",
                  mode: "existing",
                },
              });
              await tx.appointment.update({
                where: { id: result.code, customerId: client.id },
                data: { source: "ERP", notes: "Recorrência semanal" },
              });
            }
          } else throw Error();
        } else throw Error();
        await tx.adminAuditLog.create({
          data: {
            barberShopId: shop,
            adminEmail: session.email,
            action: "CENTRAL_" + op.toUpperCase(),
            details: { id },
          },
        });
      },
      { isolationLevel: "Serializable", timeout: 15000 },
    );
  } catch {
    status = "erro";
  }
  redirect(root + "?area=" + area + "&status=" + status);
}
