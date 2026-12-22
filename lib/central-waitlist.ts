import { prisma } from "@/lib/prisma";
import { accessTotem, book } from "@/lib/totem-booking";
import { readTotems } from "@/lib/totem-config";
import { writeWorkspace, type WaitlistConfig } from "@/lib/erp-workspace";
import { dayKey } from "@/lib/customer-reports-model";
import { createHash } from "node:crypto";

type Slot = {
  id: string;
  barberId: string | null;
  serviceId: string | null;
  unitId: string;
  startsAt: Date;
  endsAt: Date | null;
};
export function compatible(w: WaitlistConfig, a: Slot) {
  return (
    !!a.barberId &&
    !!a.serviceId &&
    w.unitId === a.unitId &&
    w.requestedDate === dayKey(a.startsAt) &&
    w.serviceId === a.serviceId &&
    (!w.barberId || w.barberId === a.barberId)
  );
}
export function binding(w: WaitlistConfig, a: Slot) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        w.id,
        w.customerName,
        w.phone,
        w.createdAt,
        a.id,
        a.startsAt,
        a.endsAt,
        a.unitId,
        a.barberId,
        a.serviceId,
      ]),
    )
    .digest("hex");
}
// Run only after cancellation commits. If a candidate becomes unavailable, keep them on the list.
export async function offerCancelledSlot(shop: string, tenant: string, id: string) {
  const candidates = await prisma.centralItem.findMany({
    where: { shop, kind: "reserve", subject: { startsWith: id + "/" } },
    orderBy: { created: "asc" },
    take: 5,
  });
  for (const item of candidates) {
    try {
      const ok = await prisma.$transaction(
        async (tx) => {
          const permit = await tx.centralItem.findFirstOrThrow({
            where: { shop, id: item.id, kind: "reserve" },
          });
          const { waiting, hash } = JSON.parse(permit.data);
          const a = await tx.appointment.findFirstOrThrow({
            where: { barberShopId: shop, id, status: "CANCELED", startsAt: { gt: new Date() } },
          });
          const data = await tx.barberShop.findUniqueOrThrow({
            where: { id: shop },
            select: { enabledFeatures: true },
          });
          const cfg = readTotems(data.enabledFeatures)[a.unitId];
          if (!cfg?.enabled) return false;
          const c = await accessTotem(tx, { tenant, unit: a.unitId, token: cfg.token });
          const w = c.ws.waitlist.find((r) => r.id === waiting);
          if (
            c.shop.id !== shop ||
            !a.serviceId ||
            !a.barberId ||
            !w ||
            !compatible(w, a) ||
            binding(w, a) !== hash
          )
            return false;
          const booked = await book(tx, c, {
            day: w.requestedDate,
            time: new Date(+a.startsAt - 10800000).toISOString().slice(11, 16),
            serviceId: a.serviceId,
            barberId: a.barberId,
            identity: {
              mode: "existing",
              name: w.customerName,
              phone: w.phone,
              cpf: "",
              birthDate: "",
              email: "",
            },
          });
          const next = await tx.appointment.update({
            where: { id: booked.code, barberShopId: shop },
            data: { source: "ERP", notes: "Encaixe autorizado na lista de espera" },
          });
          if (
            next.startsAt.getTime() !== a.startsAt.getTime() ||
            !next.endsAt ||
            !a.endsAt ||
            next.endsAt > a.endsAt ||
            next.customerId === a.customerId
          )
            throw Error();
          c.ws.waitlist = c.ws.waitlist.filter((r) => r.id !== waiting);
          await tx.barberShop.update({
            where: { id: shop },
            data: { enabledFeatures: writeWorkspace(data.enabledFeatures, c.ws) },
          });
          await tx.centralItem.deleteMany({
            where: { shop, kind: "reserve", subject: { startsWith: id + "/" } },
          });
          await tx.adminAuditLog.create({
            data: {
              barberShopId: shop,
              action: "WAITLIST_AUTO_FILLED",
              adminEmail: "Sistema",
              details: { from: id, appointmentId: next.id, authorizedBy: permit.actor },
            },
          });
          return true;
        },
        { isolationLevel: "Serializable", timeout: 12000 },
      );
      if (ok) return true;
    } catch {
      continue;
    }
  }
  return false;
}
