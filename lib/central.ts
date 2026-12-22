import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { readWorkspace } from "@/lib/erp-workspace";
import { notFound } from "next/navigation";
import { blank, type Display } from "./central-model";
export async function context(tenant: string) {
  const session = await requireTenantAccess(tenant);
  const shop = await prisma.barberShop.findFirstOrThrow({
    where: { tenantCode: tenant.toUpperCase(), accessReleased: true, status: "APPROVED" },
    select: { id: true, tradeName: true, enabledFeatures: true, activePlan: true, requestedPlan: true },
  });
  const owner = session.type === "ADMIN" || session.role === "OWNER";
  const actor = session.type === "ADMIN" ? "admin:" + session.email : session.userId;
  if (session.type === "TENANT" && session.barberShopId !== shop.id) notFound();
  return {
    session,
    shop: shop.id,
    owner,
    actor,
    pro: (shop.activePlan ?? shop.requestedPlan) === "PRO",
    ws: readWorkspace(shop.enabledFeatures),
    business: shop.tradeName,
    features: shop.enabledFeatures,
  };
}
export async function display(shop: string, subject: string): Promise<Display> {
  const item = await prisma.centralItem.findUnique({
    where: { shop_kind_subject: { shop, kind: "display", subject } },
  });
  return item ? JSON.parse(item.data) : blank;
}

type CustomerSummary = {
  id: string;
  name: string;
  count: number;
  amount: string;
  first: Date | null;
  last: Date | null;
  tag: string;
};
/** Segment before paging. Neither names nor command totals cross the shop boundary. */
export async function customerPage(shop: string, query: string, filter: string, page: number, now: Date) {
  const inactive = new Date(+now - 60 * 86400000);
  return prisma.$queryRaw<CustomerSummary[]>`
  WITH totals AS (
    SELECT c.id, c.name, COUNT(b.id)::int AS count, COALESCE(SUM(b.total),0)::text AS amount,
           MIN(b."closedAt") AS first, MAX(b."closedAt") AS last
    FROM "Customer" c LEFT JOIN "ServiceCommand" b
      ON b."customerId"=c.id AND b."barberShopId"=c."barberShopId" AND b.status='CLOSED'
    WHERE c."barberShopId"=${shop} AND c.active AND strpos(lower(c.name),lower(${query.slice(0, 80)}))>0
    GROUP BY c.id, c.name
  ), segments AS (
    SELECT *, CASE WHEN last <= ${inactive} THEN 'Inativo' WHEN count>=6 THEN 'VIP'
      WHEN count>=2 THEN 'Recorrente' ELSE 'Novo' END AS tag FROM totals
  )
  SELECT * FROM segments WHERE ${filter}='' OR tag=${filter}
  ORDER BY name,id LIMIT 31 OFFSET ${(page - 1) * 30}
 `;
}
