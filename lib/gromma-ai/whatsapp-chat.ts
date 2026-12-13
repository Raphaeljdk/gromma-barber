import { Prisma, type GrommaAiConversation } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readWorkspace } from "@/lib/erp-workspace";
import { readGrommaAiSettings } from "./barbershop-settings";
import { bookWithGrommaAi, isBookingProposal, type BookingProposal } from "./booking";
import { getAvailableSlots, runGrommaAi } from "./engine";
import { customerAppointments, changeCustomerAppointment, createSubscriptionInvite, showDate, type AppointmentOperation } from "./customer-actions";
import { findVerifiedCustomer } from "./meta";
import { isConfirmation, isOptOut } from "./policy";

export async function whatsappReply(shopId:string,conversation:GrommaAiConversation,phone:string,name:string,message:string){
  const shop=await prisma.barberShop.findUniqueOrThrow({where:{id:shopId}});
  const w=readWorkspace(shop.enabledFeatures), settings=readGrommaAiSettings(shop.enabledFeatures), flags=settings.automations;
  const identity=await findVerifiedCustomer(shopId,phone);
  const customer=identity.customer;
  await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{customerId:customer?.id??null,customerPhone:phone}});
  if(isOptOut(message)){
    await prisma.grommaAiContact.upsert({where:{barberShopId_phone:{barberShopId:shopId,phone}},create:{barberShopId:shopId,phone,consentEvidence:"Revogação pelo WhatsApp"},update:{utilityConsent:false,marketingConsent:false,consentEvidence:"Revogação pelo WhatsApp"}});
    return "Preferências atualizadas. Você não receberá mais mensagens automáticas proativas.";
  }
  if(conversation.status!=="BOT")return null;
  const handoff=async(reply=settings.humanHandoffMessage)=>{
    await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{status:"HUMAN",pendingOperation:Prisma.DbNull,pendingBooking:Prisma.DbNull}});
    return reply;
  };
  if(identity.ambiguous)return handoff("Encontramos mais de um cadastro com o seu telefone. A equipe precisa verificar sua identidade.");
  if(!flags.answerQuestions)return handoff();
  const offer=async()=>{
    if(!flags.subscriptionSales)return "";
    const verified=await findVerifiedCustomer(shopId,phone);
    if(!verified.customer||w.clubMembers.some(m=>m.customerId===verified.customer!.id&&m.status!=="CANCELED")||!w.clubPlans.some(p=>p.active&&!p.hidden))return "";
    const consent=await prisma.grommaAiContact.findUnique({where:{barberShopId_phone:{barberShopId:shopId,phone}}});
    if(!consent?.marketingConsent)return "";
    // At most one offer per conversation; do not force marketing on every turn.
    const prior=await prisma.grommaAiMessage.findFirst({where:{conversationId:conversation.id,role:"assistant",content:{contains:"Conhecer nossos planos de assinatura?"}}});
    return prior?"":"\nConhecer nossos planos de assinatura? Posso explicar os benefícios."
  };
  if(isConfirmation(message)){
    if(flags.bookAppointments&&isBookingProposal(conversation.pendingBooking)){
      const proposal=conversation.pendingBooking;
      if(proposal.customerPhone!==phone)return handoff();
      try{
        const booking=await bookWithGrommaAi(shopId,conversation.id,proposal);
        return "Agendamento registrado: "+booking.serviceName+" com "+booking.barberName+" em "+showDate(new Date(booking.startsAt))+". Protocolo: "+booking.appointmentId+". Status: "+(booking.status==="CONFIRMED"?"confirmado":"agendado, aguardando confirmação da barbearia")+"."+await offer();
      }catch{return handoff("Não consegui registrar a reserva. A recepção pode conferir o horário.");}
    }
    if(customer&&conversation.pendingOperation&&typeof conversation.pendingOperation==="object"&&!Array.isArray(conversation.pendingOperation)){
      const op=conversation.pendingOperation as unknown as AppointmentOperation;
      if((op.kind==="confirm"&&flags.confirmAppointments)||(["cancel","reschedule"].includes(op.kind)&&flags.reschedule)){
        try{const updated=await changeCustomerAppointment(shopId,customer.id,conversation.id,op);
          return op.kind==="cancel"?"Agendamento cancelado.":op.kind==="confirm"?"Sua presença foi confirmada.":"Remarcação registrada para "+showDate(updated.startsAt)+".";
        }catch{return handoff("Não foi possível alterar o agendamento pelas regras atuais. A recepção irá conferir.");}
      }
    }
    return "Não há proposta de agendamento ou alteração pendente para confirmar.";
  }
  // Clear prior proposals when a different message is received.
  if(conversation.pendingBooking||conversation.pendingOperation)await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:Prisma.DbNull,pendingOperation:Prisma.DbNull}});
  if(/^(desistir|não confirmo|nao confirmo)$/i.test(message))return "Proposta descartada. Nenhum horário foi alterado.";
  const recent=await prisma.grommaAiMessage.findMany({where:{conversationId:conversation.id},orderBy:{createdAt:"desc"},take:12});
  const answer=await runGrommaAi(shopId,recent.reverse().filter(m=>m.role!=="system"),message,{name:customer?.name||name||"Cliente",phone});
  if(answer.action==="handoff")return handoff();
  if(answer.action==="appointments"){
    if(!customer)return "Não encontrei um cadastro único no seu telefone. Fale com a recepção.";
    const appointments=await customerAppointments(shopId,customer.id);
    return appointments.length?appointments.map(a=>showDate(a.startsAt)+" — "+(a.service?.name||"Serviço")+" — "+a.unit.name+" — "+(a.barber?.name||"Profissional a definir")+" (código "+a.id+")").join("\n"):"Você não possui agendamentos futuros.";
  }
  if(answer.action==="cancel"||answer.action==="reschedule"){
    if(!customer||!flags.reschedule)return handoff();
    const a=(await customerAppointments(shopId,customer.id)).find(a=>a.id===answer.appointmentId);
    if(!a)return "Escolha um dos seus agendamentos. Solicite a lista de horários.";
    const start=answer.start;
    if(answer.action==="reschedule"&&(!start||!a.serviceId||!a.barberId||!(await getAvailableSlots(shopId,a.unitId,a.serviceId,start,a.barberId)).available))return "Informe outro horário disponível.";
    const op:AppointmentOperation={kind:answer.action,appointmentId:a.id,originalStartsAt:a.startsAt.toISOString(),originalUpdatedAt:a.updatedAt.toISOString(),...(start?{start}:{})};
    await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingOperation:op as unknown as Prisma.InputJsonValue}});
    return (op.kind==="cancel"?"Cancelar":"Remarcar")+" o agendamento de "+showDate(a.startsAt)+(op.kind==="reschedule"?" para "+showDate(new Date(start!)):"")+"? Responda CONFIRMO para efetivar ou DESISTIR.";
  }
  if(answer.action==="subscription_cancel"){
    await prisma.adminAuditLog.create({data:{barberShopId:shopId,adminEmail:"Gromma I.A.",action:"GROMMA_AI_SUBSCRIPTION_CANCEL_REQUEST",details:{customerId:customer?.id??null,conversationId:conversation.id}}});
    return handoff("Registrei sua solicitação de atendimento. "+(w.businessContactEmail?"Você pode formalizar o cancelamento no e-mail "+w.businessContactEmail+". ":"A equipe informará o canal para formalizar o cancelamento. ")+"Nenhum plano foi cancelado automaticamente.");
  }
  if(answer.action==="subscription_buy"){
    if(!customer||!flags.subscriptionSales)return handoff();
    try{return "Para conferir as condições e confirmar a contratação no portal seguro: "+await createSubscriptionInvite(shopId,customer.id,answer.planId)+" (link válido por 1 hora). Nenhum débito foi realizado.";}
    catch{return handoff("A contratação precisa ser verificada pela recepção.");}
  }
  if(answer.action==="book"){
    if(!flags.bookAppointments)return handoff();
    const proposal:BookingProposal={serviceId:answer.serviceId,unitId:answer.unitId,barberId:answer.barberId||"",start:answer.start,customerName:customer?.name||name,customerPhone:phone};
    if(!isBookingProposal(proposal)||proposal.customerName.trim().length<2)return "Informe seu nome e os dados do agendamento.";
    const available=await getAvailableSlots(shopId,proposal.unitId,proposal.serviceId,proposal.start,proposal.barberId);
    if(!available.available)return available.reason;
    await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{pendingBooking:proposal as unknown as Prisma.InputJsonValue}});
    return "Confira: "+available.serviceName+" com "+available.professionals![0].name+" em "+showDate(new Date(proposal.start))+". Responda CONFIRMO para gravar na agenda ou DESISTIR.";
  }
  if(/^(obrigad[oa]|valeu|era isso|tudo certo)[.! ]*$/i.test(message))return "Por nada!"+await offer();
  return answer.reply;
}
