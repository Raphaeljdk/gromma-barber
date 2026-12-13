import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readWorkspace, writeWorkspace } from "@/lib/erp-workspace";
import { effectiveServiceMinutes } from "@/lib/service-scheduling";
import { hasAgendaBlock, withinAgendaHours } from "@/lib/agenda-availability";
import { professionalCanServeAt } from "@/lib/professional-profile";
import { unitPolicy, noShowUntil } from "@/lib/unit-operations-policy";

export type BookingProposal = {
  serviceId: string; unitId: string; barberId: string; start: string;
  customerName: string; customerPhone: string;
};
const activeStatuses = ["SCHEDULED","CONFIRMED","CHECKED_IN","IN_SERVICE"] as const;
export function isBookingProposal(value: unknown): value is BookingProposal {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return ["serviceId","unitId","barberId","start","customerName","customerPhone"].every(k => typeof v[k] === "string" && (v[k] as string).length > 0);
}
export async function bookWithGrommaAi(shopId: string, conversationId: string, input: BookingProposal) {
  const startsAt = new Date(input.start);
  const phone = input.customerPhone.replace(/\D/g, "");
  const name = input.customerName.trim().replace(/\s+/g," ").slice(0,120);
  if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() < Date.now() + 5*60_000 || startsAt.getTime() > Date.now() + 90*86400_000)
    throw new Error("Escolha uma data futura válida.");
  if (!/^(?:55)?\d{10,11}$/.test(phone) || name.length < 2) throw new Error("Informe nome e telefone com DDD.");
  if (!input.barberId) throw new Error("Selecione um profissional para reservar.");
  try {
    return await prisma.$transaction(async tx => {
      // Lock the conversation first: simultaneous confirmations must not create duplicate bookings.
      const locked = await tx.$queryRaw<Array<{id:string;pendingBooking:unknown}>>`SELECT "id","pendingBooking" FROM "GrommaAiConversation" WHERE "id" = ${conversationId} AND "barberShopId" = ${shopId} AND "pendingBooking" IS NOT NULL AND "status" = 'BOT' FOR UPDATE`;
      if (!locked.length || !isBookingProposal(locked[0].pendingBooking) || Object.keys(input).some(k=>input[k as keyof BookingProposal]!== (locked[0].pendingBooking as BookingProposal)[k as keyof BookingProposal])) throw new Error("Esta proposta já foi concluída. Inicie outro agendamento.");
      const [shop, unit, service, barber] = await Promise.all([
        tx.barberShop.findUnique({where:{id:shopId},select:{enabledFeatures:true}}),
        tx.barberShopUnit.findFirst({where:{id:input.unitId,barberShopId:shopId,active:true}}),
        tx.service.findFirst({where:{id:input.serviceId,barberShopId:shopId,active:true}}),
        tx.shopUser.findFirst({where:{id:input.barberId,barberShopId:shopId,active:true,role:{in:["OWNER","MANAGER","BARBER"]},OR:[{unitId:null},{unitId:input.unitId}]}}),
      ]);
      if (!shop || !unit || !service || !barber) throw new Error("Serviço, unidade ou profissional não está mais disponível.");
      const workspace = readWorkspace(shop.enabledFeatures);
      if(workspace.serviceCatalogSettings[service.id]?.hidden)throw new Error("Serviço indisponível para reserva online.");
      const duration = effectiveServiceMinutes(service.durationMinutes,workspace.serviceCatalogSettings[service.id]);
      if (!Number.isSafeInteger(duration) || duration <= 0) throw new Error("Duração do serviço inválida.");
      const endsAt = new Date(startsAt.getTime() + duration*60000);
      if (!withinAgendaHours(startsAt,endsAt,workspace.settings.openHour,workspace.settings.closeHour) ||
          hasAgendaBlock(workspace.agendaBlocks,barber.id,startsAt,endsAt,unit.id) ||
          !professionalCanServeAt(workspace.professionalProfiles[barber.id],startsAt,endsAt,[service.id]))
        throw new Error("Horário fora da escala ou bloqueado. Escolha outro.");
      const occupied = await tx.appointment.findFirst({where:{
        barberShopId:shopId,barberId:barber.id,status:{in:[...activeStatuses]},
        startsAt:{lt:endsAt},OR:[{endsAt:{gt:startsAt}},{endsAt:null}]
      },select:{id:true}});
      if (occupied) throw new Error("O horário foi ocupado. Escolha outro.");
      const normalized = phone.startsWith("55") && phone.length > 11 ? phone.slice(2) : phone;
      const international="55"+normalized;
      const matches=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Customer" WHERE "barberShopId"=${shopId} AND active=true AND (regexp_replace(coalesce(phone,''),'[^0-9]','','g') IN (${normalized},${international}) OR regexp_replace(coalesce(whatsapp,''),'[^0-9]','','g') IN (${normalized},${international})) LIMIT 2`;
      if(matches.length>1)throw new Error("Há mais de um cadastro neste telefone. Fale com a recepção.");
      let customer=matches[0];
      if (customer && unitPolicy(workspace,unit.id).noShowBlockHours>0) {
        const last = await tx.appointment.findFirst({where:{barberShopId:shopId,unitId:unit.id,customerId:customer.id,status:"NO_SHOW"},orderBy:{updatedAt:"desc"},select:{updatedAt:true}});
        if (last && noShowUntil(last.updatedAt,unitPolicy(workspace,unit.id).noShowBlockHours)! > new Date()) throw new Error("Cliente com bloqueio temporário por não comparecimento.");
      }
      if (!customer) customer = await tx.customer.create({data:{barberShopId:shopId,unitId:unit.id,name,phone:normalized,whatsapp:normalized},select:{id:true}});
      const appointment = await tx.appointment.create({data:{
        barberShopId:shopId,unitId:unit.id,customerId:customer.id,barberId:barber.id,serviceId:service.id,
        startsAt,endsAt,status:workspace.settings.autoConfirm?"CONFIRMED":"SCHEDULED",source:"GROMMA_AI",
        notes:"Reserva confirmada pela Gromma I.A."
      }});
      const command = await tx.serviceCommand.create({data:{
        barberShopId:shopId,unitId:unit.id,customerId:customer.id,appointmentId:appointment.id,
        status:"OPEN",subtotal:service.price,total:service.price,discount:0
      }});
      const line=await tx.commandItem.create({data:{commandId:command.id,kind:"SERVICE",description:service.name,quantity:1,unitPrice:service.price,total:service.price}});
      workspace.bookedServices.push({appointmentId:appointment.id,services:[{id:service.id,name:service.name,price:Number(service.price),durationMinutes:duration}]});
      workspace.serviceLines.push({itemId:line.id,serviceId:service.id});
      await tx.barberShop.update({where:{id:shopId},data:{enabledFeatures:writeWorkspace(shop.enabledFeatures,workspace)}});
      await tx.grommaAiConversation.update({where:{id:conversationId},data:{pendingBooking:Prisma.DbNull,customerId:customer.id,customerPhone:normalized}});
      await tx.adminAuditLog.create({data:{barberShopId:shopId,action:"APPOINTMENT_CREATED",adminEmail:"Gromma I.A.",details:{appointmentId:appointment.id,commandId:command.id,source:"GROMMA_AI",startsAt:startsAt.toISOString()}}});
      return {appointmentId:appointment.id,commandId:command.id,status:appointment.status,serviceName:service.name,barberName:barber.name,startsAt:startsAt.toISOString()};
    },{isolationLevel:"Serializable",timeout:15000});
  } catch(e) {
    if (e instanceof Error && e.message && !e.message.includes("Prisma")) throw e;
    throw new Error("Não foi possível concluir a reserva. Confira a agenda e tente novamente.");
  }
}
