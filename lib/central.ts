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
