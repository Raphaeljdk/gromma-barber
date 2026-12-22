import { prisma } from "@/lib/prisma";
import { claimDelivery, finishDelivery, sendMeta, resolvedMetaConnections } from "@/lib/gromma-ai/meta";
import { brazilPhone } from "@/lib/gromma-ai/policy";
import { dayKey } from "@/lib/customer-reports-model";
import { money, day } from "./central-model";

export function destination(shop: string, user: string) {
  try {
    const recipients = JSON.parse(process.env.GROMMA_VERIFIED_REPORTS || "[]");
    const match = recipients.filter(
      (r: { shopId: string; userId: string }) => r.shopId === shop && r.userId === user,
    );
    return match.length === 1 ? brazilPhone(String(match[0].phone)) : null;
  } catch {
    return null;
  }
}
export async function dailyReports(now = new Date()) {
  const template = process.env.GROMMA_REPORT_TEMPLATE || "";
  const result = { sent: 0, failed: 0, skipped: 0 };
  if (!/^[a-z0-9_]{1,128}$/.test(template) || process.env.META_EMBEDDED_SIGNUP_APPROVED !== "true")
    return result;
  const end = new Date(dayKey(now) + "T00:00:00-03:00"),
    start = new Date(+end - day);
  const connections = await resolvedMetaConnections();
  const settings = await prisma.centralItem.findMany({
    where: { kind: "daily", data: "true", shop: { in: connections.map((c) => c.shopId) } },
  });
  for (const option of settings) {
    const shop = option.shop,
      scope = { barberShopId: shop };
    const to = destination(shop, option.actor),
      connection = connections.find((c) => c.shopId === shop);
    if (!to || !connection) {
      result.skipped++;
      continue;
    }
    const user = await prisma.shopUser.findFirst({
      where: {
        ...scope,
        active: true,
        id: option.actor,
        role: "OWNER",
        barberShop: { status: "APPROVED", accessReleased: true },
      },
      select: { phone: true },
    });
    if (!user || brazilPhone(user.phone || "") !== to) {
      result.skipped++;
      continue;
    }
    const [entries, completed] = await Promise.all([
      prisma.financialEntry.groupBy({
        by: ["type"],
        where: { ...scope, status: "PAID", paidAt: { gte: start, lt: end } },
        _sum: { amount: true },
      }),
      prisma.appointment.count({
        where: { ...scope, status: "COMPLETED", startsAt: { gte: start, lt: end } },
      }),
    ]);
    const amount = (type: string) => Number(entries.find((e) => e.type === type)?._sum.amount || 0);
    const key = "OWNER_REPORT:" + option.actor + ":" + dayKey(start);
    const claim = await claimDelivery(shop, key, "OWNER_REPORT");
    if (!claim) {
      result.skipped++;
      continue;
    }
    try {
      const values = [
        dayKey(start).split("-").reverse().join("/"),
        String(completed),
        money(amount("RECEIVABLE")),
        money(amount("PAYABLE")),
        money(amount("RECEIVABLE") - amount("PAYABLE")),
      ];
      const providerId = await sendMeta(connection, to, {
        type: "template",
        template: {
          name: template,
          language: { code: "pt_BR" },
          components: [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }],
        },
      });
      await finishDelivery(claim.id, "SENT", providerId);
      result.sent++;
    } catch {
      await finishDelivery(claim.id, "FAILED");
      result.failed++;
    }
  }
  return result;
}
