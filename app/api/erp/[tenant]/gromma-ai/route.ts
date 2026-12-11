import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { runGrommaAi } from "@/lib/gromma-ai/engine";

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
  const recent = await prisma.grommaAiMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "desc" }, take: 12 });
  await prisma.grommaAiMessage.create({ data: { conversationId: conversation.id, role: "user", content: message } });
  const answer = await runGrommaAi(shop.id, recent.reverse(), message);
  await prisma.$transaction([
    prisma.grommaAiMessage.create({ data: { conversationId: conversation.id, role: "assistant", content: answer.reply } }),
    ...(answer.action === "handoff" ? [prisma.grommaAiConversation.update({ where: { id: conversation.id }, data: { status: "HUMAN" } })] : []),
  ]);
  return NextResponse.json({ conversationId: conversation.id, reply: answer.reply, handoff: answer.action === "handoff" });
}
