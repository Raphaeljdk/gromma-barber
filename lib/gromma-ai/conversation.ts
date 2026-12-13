import { prisma } from "@/lib/prisma";
import { runGrommaAi, getAvailableSlots } from "@/lib/gromma-ai/engine";
import { bookWithGrommaAi, isBookingProposal, type BookingProposal } from "@/lib/gromma-ai/booking";
import { Prisma, type GrommaAiConversation } from "@prisma/client";
import { revalidatePath } from "next/cache";

export async function processConversation({shopId,tenantCode,conversation,message,identity,externalId,allowBooking=true,handoffMessage}: {
 shopId:string;tenantCode:string;conversation:GrommaAiConversation;message:string;identity?:{phone:string;name?:string};externalId?:string;allowBooking?:boolean;handoffMessage?:string;
}) {
  const recent = await prisma.grommaAiMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "desc" }, take: 12 });
  await prisma.grommaAiMessage.create({ data: { conversationId: conversation.id, role: "user", content: message, externalId } });
  let reply = "";
  let handoff = false;
  let bookedId: string | undefined;
  const pending = isBookingProposal(conversation.pendingBooking) ? conversation.pendingBooking as BookingProposal : null;
  if (pending && allowBooking && /^\s*(confirmo(?:\s+o\s+agendamento)?|sim,?\s+confirmo|pode confirmar)\s*[.!]?\s*$/i.test(message)) {
    try {
      const booking = await bookWithGrommaAi(shopId, conversation.id, pending);
      bookedId = booking.appointmentId;
      reply = "Agendamento registrado na agenda! Protocolo: " + booking.appointmentId +
        ". Serviço: " + booking.serviceName + ", profissional: " + booking.barberName +
        ", horário: " + new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(booking.startsAt)) +
        ". Status: " + (booking.status === "CONFIRMED" ? "confirmado" : "agendado, aguardando confirmação da barbearia") + ".";
      try { revalidatePath("/erp/" + encodeURIComponent(tenantCode) + "/agenda"); } catch {}
    } catch (error) {
      reply = "Não foi possível reservar. Confira a agenda e escolha outro horário.";
      await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:Prisma.DbNull}});
    }
  } else if (pending && /^\s*(cancelar|não confirmo|nao confirmo)\s*[.!]?\s*$/i.test(message)) {
    await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:Prisma.DbNull}});
    reply = "Tudo bem, descartei a proposta. Nenhum agendamento foi criado.";
  } else {
    if (pending) await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:Prisma.DbNull}});
    const answer = await runGrommaAi(shopId, recent.reverse(), message, identity);
    handoff = answer.action === "handoff";
    if (answer.action === "book" && !allowBooking) { handoff = true; reply = "Vou encaminhar sua solicitação para a equipe."; } else if (answer.action === "book") {
      const proposal: BookingProposal = {serviceId:answer.serviceId || "",unitId:answer.unitId || "",
        barberId:answer.barberId || "",start:answer.start || "",
        customerName:identity?.name || answer.customerName || "",customerPhone:identity?.phone || answer.customerPhone || ""};
      const digits = proposal.customerPhone.replace(/\D/g,"");
      const startDate = new Date(proposal.start);
      if (!isBookingProposal(proposal) || !/^(?:55)?\d{10,11}$/.test(digits) ||
          proposal.customerName.trim().length < 2 || !Number.isFinite(startDate.getTime())) {
        reply = "Para reservar, preciso de serviço, unidade, profissional, data, horário, nome e telefone com DDD.";
      } else {
        const availability = await getAvailableSlots(shopId,proposal.unitId,proposal.serviceId,proposal.start,proposal.barberId);
        if (!availability.available) reply = availability.reason;
        else {
          const [service,unit,barber] = await Promise.all([
            prisma.service.findFirst({where:{id:proposal.serviceId,barberShopId:shopId,active:true},select:{name:true}}),
            prisma.barberShopUnit.findFirst({where:{id:proposal.unitId,barberShopId:shopId,active:true},select:{name:true}}),
            prisma.shopUser.findFirst({where:{id:proposal.barberId,barberShopId:shopId,active:true},select:{name:true}})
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
    } else reply = handoff ? handoffMessage || answer.reply : answer.reply;
  }
  await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{updatedAt:new Date()}});
  await prisma.$transaction([
    prisma.grommaAiMessage.create({ data: { conversationId: conversation.id, role: "assistant", content: reply } }),
    ...(handoff ? [prisma.grommaAiConversation.update({ where: { id: conversation.id }, data: { status: "HUMAN", pendingBooking: Prisma.DbNull } })] : []),
  ]);
  return {conversationId:conversation.id,reply,handoff,appointmentId:bookedId};
}
