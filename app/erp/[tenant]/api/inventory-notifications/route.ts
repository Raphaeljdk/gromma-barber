import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { loadInventoryNotifications } from "@/lib/inventory-notifications";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ tenant: string }> }) {
  const tenantCode = (await params).tenant.toUpperCase();
  const viewer = await requireTenantAccess(tenantCode);
  const headers = { "Cache-Control": "private, no-store" };
  if (viewer.type === "TENANT" && viewer.role !== "OWNER")
    return NextResponse.json({ error: "Sem permissão" }, { status: 403, headers });
  const shop = await prisma.barberShop.findUnique({
    where: { tenantCode },
    select: { id: true, status: true, accessReleased: true, units: { select: { id: true, name: true, active: true } } },
  });
  if (!shop || !shop.accessReleased || shop.status !== "APPROVED" ||
      (viewer.type === "TENANT" && viewer.barberShopId !== shop.id))
    return NextResponse.json({ error: "Indisponível" }, { status: 404, headers });

  const notices = await loadInventoryNotifications(shop.id, tenantCode, shop.units);
  const unread = notices.filter(notice => !notice.read);
  const recent = [...unread, ...notices.filter(notice => notice.read)].slice(0, 4)
    .map(({ id, kind, title, description, href, read, unitName }) => ({ id, kind, title, description, href, read, unitName }));
  return NextResponse.json({
    unread: unread.length,
    pendingPurchases: notices.filter(notice => notice.kind === "compra" && notice.purchaseStatus === "PENDENTE").length,
    recent,
  }, { headers });
}
