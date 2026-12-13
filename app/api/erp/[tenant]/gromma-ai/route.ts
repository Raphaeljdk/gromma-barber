import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { processConversation } from "@/lib/gromma-ai/conversation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await context.params;
  const tenantCode = decodeURIComponent(tenant).trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) return NextResponse.json({ error: "tenant inválido" }, { status: 400 });
  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findFirst({ where: { tenantCode, status: "APPROVED", accessReleased: true }, select: { id: true } });
  if (!shop || (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) return NextResponse.json({ error: "acesso negado" }, { status: 403 });
  if (viewer.type === "TENANT" && !["OWNER","MANAGER","RECEPTIONIST"].includes(viewer.role)) return NextResponse.json({ error: "permissão negada" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const id = typeof body?.conversationId === "string" ? body.conversationId : "";
  if (!message || message.length > 1200) return NextResponse.json({ error: "mensagem inválida" }, { status: 400 });
  let conversation = id ? await prisma.grommaAiConversation.findFirst({ where: { id, barberShopId: shop.id } }) : null;
  if (id && !conversation) return NextResponse.json({ error: "conversa não encontrada" }, { status: 404 });
  if (!conversation) conversation = await prisma.grommaAiConversation.create({ data: { barberShopId: shop.id } });
  if (conversation.status !== "BOT") return NextResponse.json({ error: "conversa em atendimento humano ou encerrada" }, { status: 409 });
  if (conversation.whatsappKey) return NextResponse.json({error:"Use a central de atendimento."},{status:403});
  const claim=await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,processing:false,status:"BOT"},data:{processing:true}});
  if (!claim.count) return NextResponse.json({error:"Conversa ocupada."},{status:409});
  try {
    conversation=await prisma.grommaAiConversation.findUniqueOrThrow({where:{id:conversation.id}});
    return NextResponse.json(await processConversation({shopId:shop.id,tenantCode,conversation,message}));
  } finally {
    await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{processing:false}});
  }
}
