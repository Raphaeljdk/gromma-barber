import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
export const dynamic = "force-dynamic";
export async function GET(_req: NextRequest, context: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await context.params;
  const tenantCode = decodeURIComponent(tenant).trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) return NextResponse.json({ error: "tenant inválido" }, { status: 400 });
  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findFirst({ where: { tenantCode, status: "APPROVED", accessReleased: true }, select: { id: true } });
  if (!shop || (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) return NextResponse.json({ error: "acesso negado" }, { status: 403 });
  if (viewer.type === "TENANT" && !["OWNER","MANAGER","RECEPTIONIST"].includes(viewer.role)) return NextResponse.json({ error: "permissão negada" }, { status: 403 });
  const conversations = await prisma.grommaAiConversation.findMany({ where: { barberShopId: shop.id, whatsappKey:null }, orderBy: { updatedAt: "desc" }, take: 25,
    select: { id: true, status: true, createdAt: true, messages: { orderBy: { createdAt: "desc" }, take: 30, select: { id: true, role: true, content: true, createdAt: true } } } });
  return NextResponse.json({ conversations:conversations.map(c=>({...c,messages:c.messages.reverse()})) }, { headers: { "Cache-Control": "no-store" } });
}
