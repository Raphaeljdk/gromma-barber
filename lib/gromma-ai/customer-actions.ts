import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readWorkspace, writeWorkspace } from "@/lib/erp-workspace";
import { canCancelOnline, unitPolicy } from "@/lib/unit-operations-policy";
import { hasAgendaBlock, withinAgendaHours } from "@/lib/agenda-availability";
import { professionalCanServeAt } from "@/lib/professional-profile";
import { randomBytes } from "node:crypto";
import { inviteHash } from "@/lib/club-invite";

export type AppointmentOperation={kind:"cancel"|"reschedule"|"confirm";appointmentId:string;originalStartsAt:string;originalUpdatedAt:string;start?:string};
export const showDate=(date:Date)=>new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(date);
export async function customerAppointments(shopId:string,customerId:string){
  return prisma.appointment.findMany({where:{barberShopId:shopId,customerId,startsAt:{gt:new Date()},status:{in:["SCHEDULED","CONFIRMED"]}},include:{service:{select:{name:true}},barber:{select:{name:true}},unit:{select:{name:true}}},orderBy:{startsAt:"asc"},take:20});
}
export async function changeCustomerAppointment(shopId:string,customerId:string,conversationId:string,operation:AppointmentOperation){
  return prisma.$transaction(async tx=>{
    const conv=await tx.grommaAiConversation.findFirst({where:{id:conversationId,barberShopId:shopId,customerId,status:"BOT"}});
    if(!conv||JSON.stringify(conv.pendingOperation)!==JSON.stringify(operation))throw Error("Proposta não está mais disponível.");
    const a=await tx.appointment.findFirst({where:{id:operation.appointmentId,barberShopId:shopId,customerId},include:{command:true}});
    if(!a||!["SCHEDULED","CONFIRMED"].includes(a.status)||a.startsAt.toISOString()!==operation.originalStartsAt||a.updatedAt.toISOString()!==operation.originalUpdatedAt||a.startsAt<=new Date())throw Error("Agendamento alterado ou indisponível.");
    const shop=await tx.barberShop.findUniqueOrThrow({where:{id:shopId}});
    const w=readWorkspace(shop.enabledFeatures);
    if(operation.kind!=="confirm"&&(!canCancelOnline(a.startsAt,new Date(),unitPolicy(w,a.unitId).cancellationMinutes)||w.bookingRules.mode==="CUSTOM"))throw Error("A alteração exige atendimento da recepção pelas regras da barbearia.");
    if(operation.kind!=="confirm"&&a.command&&(a.command.status!=="OPEN"||w.commandPayments.some(p=>p.commandId===a.command!.id)))throw Error("Comanda com pagamento ou encerrada. Fale com a recepção.");
    let data:Prisma.AppointmentUpdateInput={};
    if(operation.kind==="cancel"){
      data={status:"CANCELED"};
      if(a.command)await tx.serviceCommand.update({where:{id:a.command.id},data:{status:"CANCELED",closedAt:new Date()}});
    }else if(operation.kind==="confirm"){
      data={status:"CONFIRMED"};
    }else {
      const start=new Date(operation.start||"");
      const duration=a.endsAt?a.endsAt.getTime()-a.startsAt.getTime():0;
      const end=new Date(start.getTime()+duration);
      if(!a.barberId||!a.serviceId||!duration||!Number.isFinite(start.getTime())||start.getTime()<Date.now()+300000||start.getTime()>Date.now()+90*86400000)throw Error("Informe um novo horário válido.");
      const [pro,unit,service]=await Promise.all([
        tx.shopUser.findFirst({where:{id:a.barberId,barberShopId:shopId,active:true,role:{in:["OWNER","MANAGER","BARBER"]},OR:[{unitId:null},{unitId:a.unitId}]}}),
        tx.barberShopUnit.findFirst({where:{id:a.unitId,barberShopId:shopId,active:true}}),
        tx.service.findFirst({where:{id:a.serviceId,barberShopId:shopId,active:true}}),
      ]);
      if(!pro||!unit||!service||!withinAgendaHours(start,end,w.settings.openHour,w.settings.closeHour)||hasAgendaBlock(w.agendaBlocks,a.barberId,start,end,a.unitId)||!professionalCanServeAt(w.professionalProfiles[a.barberId],start,end,[a.serviceId]))throw Error("Novo horário fora da escala ou bloqueado.");
      const conflict=await tx.appointment.findFirst({where:{id:{not:a.id},barberShopId:shopId,barberId:a.barberId,status:{in:["SCHEDULED","CONFIRMED","CHECKED_IN","IN_SERVICE"]},startsAt:{lt:end},OR:[{endsAt:{gt:start}},{endsAt:null}]}});
      if(conflict)throw Error("Novo horário ocupado.");
      data={startsAt:start,endsAt:end,status:w.settings.autoConfirm?"CONFIRMED":"SCHEDULED"};
    }
    const updated=await tx.appointment.update({where:{id:a.id},data});
    await tx.grommaAiConversation.update({where:{id:conversationId},data:{pendingOperation:Prisma.DbNull}});
    await tx.adminAuditLog.create({data:{barberShopId:shopId,adminEmail:"Gromma I.A.",action:operation.kind==="cancel"?"APPOINTMENT_CANCELED":operation.kind==="reschedule"?"APPOINTMENT_RESCHEDULED":"APPOINTMENT_STATUS_CHANGED",details:{appointmentId:a.id,customerId,previousStartsAt:a.startsAt.toISOString(),newStartsAt:updated.startsAt.toISOString(),previousStatus:a.status,newStatus:updated.status,performedVia:"GROMMA_AI"}}});
    return updated;
  },{isolationLevel:"Serializable"});
}
export async function createSubscriptionInvite(shopId:string,customerId:string,planId:string){
  const origin=new URL(process.env.GROMMA_PUBLIC_ORIGIN||"");
  if(origin.protocol!=="https:"||origin.pathname!=="/"||origin.username||origin.password)throw Error("Portal de contratação não configurado.");
  return prisma.$transaction(async tx=>{
    const shop=await tx.barberShop.findUniqueOrThrow({where:{id:shopId}});
    const w=readWorkspace(shop.enabledFeatures);
    if(!shop.tenantCode||!w.clubPlans.some(p=>p.id===planId&&p.active&&!p.hidden)||w.clubMembers.some(m=>m.customerId===customerId&&m.status!=="CANCELED"))throw Error("Plano indisponível ou cliente já assinante.");
    const token=randomBytes(32).toString("hex");
    w.clubInvites=w.clubInvites.filter(i=>i.usedAt||new Date(i.expiresAt)>new Date());
    w.clubInvites.push({hash:inviteHash(token)!,customerId,expiresAt:new Date(Date.now()+3600000).toISOString()});
    await tx.barberShop.update({where:{id:shopId},data:{enabledFeatures:writeWorkspace(shop.enabledFeatures,w)}});
    await tx.adminAuditLog.create({data:{barberShopId:shopId,adminEmail:"Gromma I.A.",action:"GROMMA_AI_CLUB_INVITE",details:{customerId,planId}}});
    return origin.origin+"/clube/"+encodeURIComponent(shop.tenantCode)+"/"+token;
  },{isolationLevel:"Serializable"});
}
