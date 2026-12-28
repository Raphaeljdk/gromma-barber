import { isPendingGrommaContract } from "@/lib/contract-status";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { runGrommaAi, getAvailableSlots } from "@/lib/gromma-ai/engine";
import { bookWithGrommaAi, isBookingProposal, type BookingProposal } from "@/lib/gromma-ai/booking";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await context.params;
  const tenantCode = decodeURIComponent(tenant).trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) return NextResponse.json({ error: "tenant inválido" }, { status: 400 });
  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findFirst({ where: { tenantCode, status: "APPROVED", accessReleased: true }, select: { id: true, enabledFeatures: true } });
  if (!shop || (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) return NextResponse.json({ error: "acesso negado" }, { status: 403 });
  if (isPendingGrommaContract(shop.enabledFeatures)) return NextResponse.json({ error: "O uso de IA será disponibilizado após a contratação de um plano." }, { status: 403 });
  if (viewer.type === "TENANT" && !["OWNER","MANAGER","RECEPTIONIST"].includes(viewer.role)) return NextResponse.json({ error: "permissão negada" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const id = typeof body?.conversationId === "string" ? body.conversationId : "";
  if (!message || message.length > 1200) return NextResponse.json({ error: "mensagem inválida" }, { status: 400 });
  let conversation = id ? await prisma.grommaAiConversation.findFirst({ where: { id, barberShopId: shop.id, whatsappKey: null } }) : null;
  if (id && !conversation) return NextResponse.json({ error: "conversa não encontrada" }, { status: 404 });
  if (!conversation) conversation = await prisma.grommaAiConversation.create({ data: { barberShopId: shop.id } });
  if (conversation.status !== "BOT") return NextResponse.json({ error: "conversa em atendimento humano ou encerrada" }, { status: 409 });
  const lease=new Date(Date.now()+90000);
  const claim=await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,status:"BOT",OR:[{processingUntil:null},{processingUntil:{lt:new Date()}}]},data:{processingUntil:lease}});
  if(!claim.count)return NextResponse.json({error:"Conversa ocupada"},{status:409});
  try {
  conversation=await prisma.grommaAiConversation.findUniqueOrThrow({where:{id:conversation.id}});
  const recent = await prisma.grommaAiMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "desc" }, take: 12 });
  await prisma.grommaAiMessage.create({ data: { conversationId: conversation.id, role: "user", content: message } });
  let reply = "";
  let handoff = false;
  let bookedId: string | undefined;
  const pending = isBookingProposal(conversation.pendingBooking) ? conversation.pendingBooking as BookingProposal : null;
  if (pending && /^\s*(confirmo(?:\s+o\s+agendamento)?|sim,?\s+confirmo)\s*[.!]?\s*$/i.test(message)) {
    try {
      const booking = await bookWithGrommaAi(shop.id, conversation.id, pending);
      bookedId = booking.appointmentId;
      reply = "Agendamento registrado na agenda! Protocolo: " + booking.appointmentId +
        ". Serviço: " + booking.serviceName + ", profissional: " + booking.barberName +
        ", horário: " + new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(booking.startsAt)) +
        ". Status: " + (booking.status === "CONFIRMED" ? "confirmado" : "agendado, aguardando confirmação da barbearia") + ".";
      try{revalidatePath("/erp/" + encodeURIComponent(tenantCode) + "/agenda");}catch{}
    } catch (error) {
      reply = "Não foi possível reservar. Confira a agenda e escolha outro horário.";
      await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:Prisma.DbNull}});
    }
  } else if (pending && /^\s*(cancelar|não confirmo|nao confirmo)\s*[.!]?\s*$/i.test(message)) {
    await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:Prisma.DbNull}});
    reply = "Tudo bem, descartei a proposta. Nenhum agendamento foi criado.";
  } else {
    if (pending) await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:Prisma.DbNull}});
    const answer = await runGrommaAi(shop.id, recent.reverse(), message);
    handoff = answer.action === "handoff";
    if (answer.action === "book") {
      const proposal: BookingProposal = {serviceId:answer.serviceId || "",unitId:answer.unitId || "",
        barberId:answer.barberId || "",start:answer.start || "",
        customerName:answer.customerName || "",customerPhone:answer.customerPhone || ""};
      const digits = proposal.customerPhone.replace(/\D/g,"");
      const startDate = new Date(proposal.start);
      if (!isBookingProposal(proposal) || !/^(?:55)?\d{10,11}$/.test(digits) ||
          proposal.customerName.trim().length < 2 || !Number.isFinite(startDate.getTime())) {
        reply = "Para reservar, preciso de serviço, unidade, profissional, data, horário, nome e telefone com DDD.";
      } else {
        const availability = await getAvailableSlots(shop.id,proposal.unitId,proposal.serviceId,proposal.start,proposal.barberId);
        if (!availability.available) reply = availability.reason;
        else {
          const [service,unit,barber] = await Promise.all([
            prisma.service.findFirst({where:{id:proposal.serviceId,barberShopId:shop.id,active:true},select:{name:true}}),
            prisma.barberShopUnit.findFirst({where:{id:proposal.unitId,barberShopId:shop.id,active:true},select:{name:true}}),
            prisma.shopUser.findFirst({where:{id:proposal.barberId,barberShopId:shop.id,active:true},select:{name:true}})
          ]);
          if (!service || !unit || !barber) reply = "Serviço, unidade ou profissional inválido.";
          else {
            await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:proposal as unknown as Prisma.InputJsonValue}});
            reply = "Confira sua reserva: " + service.name + " na unidade " + unit.name +
              ", com " + barber.name + ", em " + new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(startDate) +
              ". Cliente: " + proposal.customerName + ", telefone: " + proposal.customerPhone +
              ". Para gravar na agenda, responda exatamente CONFIRMO. Para desistir, responda CANCELAR.";
          }
        }
      }
    } else reply = answer.reply;
  }
  await prisma.$transaction([
    prisma.grommaAiMessage.create({ data: { conversationId: conversation.id, role: "assistant", content: reply } }),
    ...(handoff ? [prisma.grommaAiConversation.update({ where: { id: conversation.id }, data: { status: "HUMAN" } })] : []),
  ]);
  await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{updatedAt:new Date()}});
  return NextResponse.json({ conversationId: conversation.id, reply, handoff, appointmentId: bookedId });
  }finally{await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,processingUntil:lease},data:{processingUntil:null}});}
}
