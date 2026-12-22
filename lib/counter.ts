import { Prisma } from "@prisma/client";
import { readWorkspace, writeWorkspace } from "./erp-workspace";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { clubIntegrationUnit } from "./club-integration-config";
import { counterCheckout, counterSettlement } from "./club-integration-bridge";
import { accessTotem, type Access } from "./totem-booking";
import { validCheckoutRead } from "./kiosk-refresh";
import { unitPolicy } from "./unit-operations-policy";
import { cents } from "./checkout";
import { safeCheckoutUrl } from "./club-integration-config";

type Request = {
  ctx: { tenant: string; unitId: string; merchantCnpj: string; entryId: string; amountCents: number };
  method: "PIX" | "CREDIT" | "DEBIT";
  id: string;
  updated: string;
  session: string;
  tip: number;
  commission?: number;
  advance: number;
  total: number;
  split: { barberId: string; amountCents: number } | null;
  url?: string;
};
export const key = (shop: string, kind: string, subject: string) => ({
  shop_kind_subject: { shop, kind, subject },
});
export async function advanceOf(tx: Prisma.TransactionClient, shop: string, appointment: string | null) {
  if (!appointment) return 0;
  const item = await tx.centralItem.findUnique({ where: key(shop, "advance", appointment) });
  return item ? Number(JSON.parse(item.data).cents) : 0;
}
export function counterUnit(tenant: string, unit: string, document?: string) {
  const enabled = clubIntegrationUnit(tenant, unit, "payments");
  return process.env.GROMMA_COUNTER_ENABLED === "true" &&
    enabled &&
    enabled.unit.merchantCnpj === (document || "").replace(/\D/g, "")
    ? enabled
    : null;
}
export async function assertMutable(tx: Prisma.TransactionClient, shop: string, id: string) {
  if (await tx.centralItem.findUnique({ where: key(shop, "counter", id) }))
    throw Error("Pagamento externo em andamento ou liquidado.");
}
export async function beginCounter(
  a: Access,
  id: string,
  expires: number,
  proof: string,
  method: Request["method"],
  expected: number,
  tip: number,
) {
  if (
    !["PIX", "CREDIT", "DEBIT"].includes(method) ||
    !Number.isSafeInteger(tip) ||
    tip < 0 ||
    !Number.isSafeInteger(expected) ||
    expires <= Date.now()
  )
    throw Error();
  const { order, shop, origin } = await prisma.$transaction(
    async (tx) => {
      const c = await accessTotem(tx, a),
        shop = c.shop.id;
      const enabled = counterUnit(a.tenant, a.unit, c.ws.unitPolicies[a.unit]?.legalDocument);
      if (!enabled || !unitPolicy(c.ws, a.unit).paymentMethods.includes(method)) throw Error();
      const command = await tx.serviceCommand.findFirstOrThrow({
        where: { id, barberShopId: shop, unitId: a.unit, status: "OPEN" },
        include: { appointment: { select: { barberId: true, serviceId: true } }, items: true },
      });
      if (!command.customerId || !validCheckoutRead({ ...command, id: "charge:" + id }, expires, proof))
        throw Error();
      const total = cents(command.total),
        advance = await advanceOf(tx, shop, command.appointmentId);
      const session = c.ws.cashSessions.find((s) => s.unitId === a.unit && !s.closedAt);
      const barberId = command.appointment?.barberId;
      if (
        !session ||
        advance > total ||
        tip > total ||
        (tip && !barberId) ||
        expected !== total - advance + tip ||
        expected <= 0
      )
        throw Error();
      const previous = await tx.centralItem.findUnique({ where: key(shop, "counter", id) });
      let order: Request;
      if (previous) {
        order = JSON.parse(previous.data);
        if (
          order.ctx.amountCents !== expected ||
          order.tip !== tip ||
          order.method !== method ||
          order.ctx.merchantCnpj !== enabled.unit.merchantCnpj
        )
          throw Error();
      } else {
        let commission = 0;
        // Only settle an unambiguous single service. Bundles and products stay in normal payroll.
        if (
          process.env.GROMMA_COUNTER_SERVICE_SPLIT === "true" &&
          barberId &&
          command.items.length === 1 &&
          command.items[0].kind === "SERVICE"
        ) {
          const opt = await tx.centralItem.findUnique({ where: key(shop, "splitOpt", a.unit) });
          if (opt?.data === '{"enabled":true}') {
            const service =
              c.ws.serviceLines.find((l) => l.itemId === command.items[0].id)?.serviceId ??
              command.appointment?.serviceId;
            const defaults =
              c.ws.commissionRules.find((r) => r.userId === barberId)?.percent ??
              c.ws.settings.defaultCommissionPercent;
            const rate = service
              ? (c.ws.professionalProfiles[barberId]?.services?.[service] ??
                c.ws.serviceCommissionOverrides[service] ??
                defaults)
              : defaults;
            if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw Error();
            const share = new Prisma.Decimal(total).mul(rate).div(100).toDecimalPlaces(0).toNumber();
            if (share <= total - advance) commission = share;
          }
        }
        order = {
          commission,
          ctx: {
            tenant: a.tenant,
            unitId: a.unit,
            merchantCnpj: enabled.unit.merchantCnpj,
            entryId: "counter-" + randomUUID(),
            amountCents: expected,
          },
          method,
          id,
          updated: command.updatedAt.toISOString(),
          session: session.id,
          total,
          advance,
          tip,
          split: tip + commission > 0 && barberId ? { barberId, amountCents: tip + commission } : null,
        };
        await tx.centralItem.create({
          data: {
            shop,
            kind: "counter",
            subject: id,
            actor: command.customerId,
            data: JSON.stringify(order),
          },
        });
      }
      return { order, shop, origin: enabled.config.checkoutOrigin };
    },
    { isolationLevel: "Serializable" },
  );
  if (order.url) return safeCheckoutUrl(order.url, origin);
  const result = await counterCheckout(order.ctx, method, order.split);
  await prisma.centralItem.updateMany({
    where: { shop, kind: "counter", subject: id, data: JSON.stringify(order) },
    data: { data: JSON.stringify({ ...order, url: result.url }) },
  });
  return result.url;
}

export async function settleCounter(
  a: Access,
  id: string,
  finish: (tx: Prisma.TransactionClient, shop: string, form: FormData) => Promise<void>,
) {
  const c = await accessTotem(prisma, a),
    shop = c.shop.id;
  const item = await prisma.centralItem.findUnique({ where: key(shop, "counter", id) });
  if (!item) return "missing";
  const order = JSON.parse(item.data) as Request & { paid?: boolean };
  if (order.ctx.unitId !== a.unit || order.ctx.tenant !== a.tenant || order.id !== id) throw Error();
  if (order.paid) return "paid";
  if (!counterUnit(a.tenant, a.unit, c.ws.unitPolicies[a.unit]?.legalDocument)) throw Error();
  const result = await counterSettlement(order.ctx, order.method, order.split);
  if (result.state === "pending") return "pending";
  await prisma.$transaction(
    async (tx) => {
      const fresh = await tx.centralItem.findUniqueOrThrow({ where: { id: item.id } });
      if (fresh.data !== item.data) throw Error();
      if (result.state === "expired") {
        await tx.centralItem.delete({ where: { id: item.id } });
        return;
      }
      const command = await tx.serviceCommand.findFirstOrThrow({
        where: {
          id,
          unitId: a.unit,
          barberShopId: shop,
          status: "OPEN",
          updatedAt: new Date(order.updated),
        },
      });
      if (
        command.customerId !== item.actor ||
        cents(command.total) !== order.total ||
        (await advanceOf(tx, shop, command.appointmentId)) !== order.advance
      )
        throw Error();
      await tx.centralItem.create({
        data: {
          shop,
          kind: "counterReceipt",
          actor: "PROVIDER",
          subject: result.transactionId,
          data: JSON.stringify({ id, paidAt: result.paidAt, tip: order.tip, reference: result.reference }),
        },
      });
      const form = new FormData();
      form.set("sessionId", order.session);
      form.set("commandId", id);
      form.set("expectedTotal", String(order.total));
      form.set(order.method, ((order.total - order.advance) / 100).toFixed(2));
      await finish(tx, shop, form);
      if (order.commission && order.split) {
        const userId = order.split.barberId;
        const current = await tx.barberShop.findUniqueOrThrow({
          where: { id: shop },
          select: { enabledFeatures: true },
        });
        const ws = readWorkspace(current.enabledFeatures);
        const receipt = ws.commandPayments.find((p) => p.commandId === id);
        if (!receipt) throw Error();
        receipt.serviceSettlement = { userId, cents: order.commission };
        await tx.barberShop.update({
          where: { id: shop },
          data: { enabledFeatures: writeWorkspace(current.enabledFeatures, ws) },
        });
        await tx.financialEntry.create({
          data: {
            barberShopId: shop,
            unitId: a.unit,
            type: "PAYABLE",
            status: "PAID",
            category: "Comissão via provedor",
            description: "Repasse da comanda " + id,
            amount: order.commission / 100,
            paidAt: result.paidAt,
            dueDate: result.paidAt,
          },
        });
      }
      if (order.split && order.tip)
        await tx.centralItem.create({
          data: {
            shop,
            kind: "tipSettled",
            subject: id,
            actor: order.split.barberId,
            data: String(order.tip),
          },
        });
      await tx.centralItem.update({
        where: { id: item.id },
        data: {
          data: JSON.stringify({ ...order, url: undefined, paid: true, transaction: result.transactionId }),
        },
      });
      await tx.adminAuditLog.create({
        data: {
          barberShopId: shop,
          adminEmail: "Totem",
          action: "COUNTER_SETTLED",
          details: {
            commandId: id,
            reference: result.reference,
            amountCents: order.ctx.amountCents,
            tip: order.tip,
          },
        },
      });
    },
    { isolationLevel: "Serializable", timeout: 12000 },
  );
  return result.state;
}
