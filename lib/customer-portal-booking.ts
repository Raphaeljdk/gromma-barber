import type { Prisma } from "@prisma/client";
import { readWorkspace, writeWorkspace } from "@/lib/erp-workspace";
import { unitHours } from "@/lib/unit-hours";
import { effectiveServiceMinutes } from "@/lib/service-scheduling";
import { hasAgendaBlock, parseAgendaInput, withinUnitHours } from "@/lib/agenda-availability";
import { professionalCanServeAt } from "@/lib/professional-profile";
import { unitPolicy, noShowUntil, canCancelOnline } from "@/lib/unit-operations-policy";
import { agendaDateKey } from "@/lib/agenda";
import { validRequestDay } from "@/lib/totem-config";
import { timeLabel } from "@/lib/totem-booking-model";
import type { PortalShop } from "@/lib/customer-portal-auth";
const statuses=["SCHEDULED","CONFIRMED","CHECKED_IN","IN_SERVICE"] as const;
export type BookingInput={unitId:string;barberId:string;serviceIds:string[];day:string;time:string;appointmentId?:string};
export async function portalSlots(tx:Prisma.TransactionClient,shop:PortalShop,customerId:string,input:BookingInput,now=new Date()){
 const {unitId,barberId,serviceIds,day}=input;
 if(!validRequestDay(day,agendaDateKey(now))||!unitId||!barberId||!serviceIds.length||serviceIds.length>8||new Set(serviceIds).size!==serviceIds.length)throw Error("Escolha unidade, serviços, profissional e data.");
 const [unit,barber,services]=await Promise.all([
 tx.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shop.id,active:true},select:{id:true,name:true}}),
 tx.shopUser.findFirst({where:{id:barberId,barberShopId:shop.id,active:true,role:{in:["OWNER","MANAGER","BARBER"]},OR:[{unitId},{unitId:null}]},select:{id:true,name:true}}),
 tx.service.findMany({where:{id:{in:serviceIds},barberShopId:shop.id,active:true},select:{id:true,name:true,price:true,durationMinutes:true}})]);
 if(!unit||!barber||services.length!==serviceIds.length)throw Error("Serviço, filial ou profissional indisponível.");
 const ws=readWorkspace(shop.enabledFeatures);
 if(services.some(s=>ws.serviceCatalogSettings[s.id]?.hidden))throw Error("Serviço indisponível.");
 const lines=serviceIds.map(id=>{const s=services.find(x=>x.id===id)!;return {id:s.id,name:s.name,price:Number(s.price),durationMinutes:effectiveServiceMinutes(s.durationMinutes,ws.serviceCatalogSettings[s.id])};});
 const duration=lines.reduce((a,b)=>a+b.durationMinutes,0);
 if(!Number.isInteger(duration)||duration<=0||duration>600||lines.some(x=>x.durationMinutes<=0))throw Error("Duração indisponível.");
 if(input.appointmentId){
 const own=await tx.appointment.findFirst({where:{id:input.appointmentId,barberShopId:shop.id,customerId,source:"CUSTOMER_PORTAL",status:{in:["SCHEDULED","CONFIRMED"]}},select:{id:true}});
 if(!own)throw Error("Agendamento indisponível.");
 }
 const start=new Date(day+"T00:00:00-03:00"),end=new Date(start.getTime()+86400000);
 const occupied=await tx.appointment.findMany({where:{barberShopId:shop.id,status:{in:[...statuses]},startsAt:{lt:end},AND:[{OR:[{endsAt:{gt:start}},{endsAt:null}]},{OR:[{barberId},{customerId}]}],...(input.appointmentId?{id:{not:input.appointmentId}}:{})},select:{startsAt:true,endsAt:true}});
 const h=unitHours(ws,unitId),step=Math.min(120,Math.max(5,Math.round(ws.settings.slotMinutes)||30)),times:string[]=[];
 for(let m=h.openMinute;m+duration<=h.closeMinute;m+=step){
 const label=timeLabel(m),from=parseAgendaInput(day+"T"+label);
 if(!from||from<=now)continue;
 const to=new Date(from.getTime()+duration*60000);
 if(!withinUnitHours(ws,unitId,from,to)||hasAgendaBlock(ws.agendaBlocks,barberId,from,to,unitId)||!professionalCanServeAt(ws.professionalProfiles[barberId],from,to,serviceIds)||occupied.some(a=>a.startsAt<to&&(!a.endsAt||a.endsAt>from)))continue;
 times.push(label);
 }
 return {times,lines,duration,ws,unit,barber};
}
async function editable(tx:Prisma.TransactionClient,shop:PortalShop,customerId:string,id:string,now:Date){
 const a=await tx.appointment.findFirst({where:{id,barberShopId:shop.id,customerId,source:"CUSTOMER_PORTAL",status:{in:["SCHEDULED","CONFIRMED"]}},include:{command:{include:{items:true}}}});
 const ws=readWorkspace(shop.enabledFeatures);
 if(!a||a.startsAt<=now||!canCancelOnline(a.startsAt,now,unitPolicy(ws,a.unitId).cancellationMinutes))throw Error("Não é possível alterar este agendamento. Procure a recepção.");
 if(a.command){
 const booked=ws.bookedServices.find(x=>x.appointmentId===a.id)?.services??[];
 const remaining=[...booked];
 if(a.command.status!=="OPEN"||Number(a.command.discount)!==0||ws.commandPayments.some(x=>x.commandId===a.command!.id)||booked.length!==a.command.items.length||a.command.items.some(i=>{
  const line=remaining.findIndex(l=>l.name===i.description&&l.price===Number(i.unitPrice)&&l.price===Number(i.total)&&Number(i.quantity)===1&&ws.serviceLines.some(x=>x.itemId===i.id&&x.serviceId===l.id));
  if(i.kind!=="SERVICE"||line<0)return true;remaining.splice(line,1);return false;
 }))throw Error("Comanda já alterada. Procure a recepção.");
 }
 return a;
}
export async function reservePortal(tx:Prisma.TransactionClient,shop:PortalShop,customerId:string,input:BookingInput,now=new Date()){
 const customer=await tx.customer.findFirst({where:{id:customerId,barberShopId:shop.id,active:true},select:{id:true}});
 if(!customer)throw Error("Conta indisponível.");
 const old=input.appointmentId?await editable(tx,shop,customerId,input.appointmentId,now):null;
 const {times,lines,duration,ws}=await portalSlots(tx,shop,customerId,input,now);
 if(!times.includes(input.time))throw Error("Horário indisponível. Busque novamente.");
 const hours=unitPolicy(ws,input.unitId).noShowBlockHours;
 if(hours>0){const last=await tx.appointment.findFirst({where:{barberShopId:shop.id,unitId:input.unitId,customerId,status:"NO_SHOW"},orderBy:{updatedAt:"desc"},select:{updatedAt:true}});const until=last?noShowUntil(last.updatedAt,hours):null;if(until&&until>now)throw Error("Agendamento bloqueado temporariamente. Procure a recepção.");}
 const startsAt=parseAgendaInput(input.day+"T"+input.time)!,endsAt=new Date(startsAt.getTime()+duration*60000);
 const total=lines.reduce((a,b)=>a+Math.round(b.price*100),0)/100;
 const data={unitId:input.unitId,barberId:input.barberId,serviceId:lines[0].id,startsAt,endsAt,status:ws.settings.autoConfirm?"CONFIRMED" as const:"SCHEDULED" as const};
 const a=old?await tx.appointment.update({where:{id:old.id},data}):await tx.appointment.create({data:{...data,barberShopId:shop.id,customerId,source:"CUSTOMER_PORTAL"},select:{id:true}});
 if(old?.command){
 const ids=old.command.items.map(x=>x.id);
 await tx.commandItem.deleteMany({where:{commandId:old.command.id}});
 ws.serviceLines=ws.serviceLines.filter(x=>!ids.includes(x.itemId));
 await tx.serviceCommand.update({where:{id:old.command.id},data:{unitId:input.unitId,subtotal:total,total,discount:0}});
 }
 const command=old?.command??await tx.serviceCommand.create({data:{barberShopId:shop.id,unitId:input.unitId,customerId,appointmentId:a.id,status:"OPEN",subtotal:total,total,discount:0},select:{id:true}});
 for(const l of lines){const item=await tx.commandItem.create({data:{commandId:command.id,kind:"SERVICE",description:l.name,quantity:1,unitPrice:l.price,total:l.price},select:{id:true}});ws.serviceLines.push({itemId:item.id,serviceId:l.id});}
 ws.bookedServices=ws.bookedServices.filter(x=>x.appointmentId!==a.id);
 ws.bookedServices.push({appointmentId:a.id,services:lines});
 await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(shop.enabledFeatures,ws)}});
 await tx.adminAuditLog.create({data:{barberShopId:shop.id,action:old?"APPOINTMENT_RESCHEDULED":"APPOINTMENT_CREATED",adminEmail:"Portal do cliente",details:{appointmentId:a.id,customerId,unitId:input.unitId,barberId:input.barberId,source:"CUSTOMER_PORTAL",scheduledAt:startsAt.toISOString()}}});
 return a.id;
}
export async function cancelPortal(tx:Prisma.TransactionClient,shop:PortalShop,customerId:string,id:string,now=new Date()){
 const a=await editable(tx,shop,customerId,id,now);
 const changed=await tx.appointment.updateMany({where:{id:a.id,barberShopId:shop.id,customerId,status:{in:["SCHEDULED","CONFIRMED"]}},data:{status:"CANCELED"}});
 if(changed.count!==1)throw Error("Agendamento alterado.");
 if(a.command){
 const command=await tx.serviceCommand.updateMany({where:{id:a.command.id,barberShopId:shop.id,customerId,status:"OPEN"},data:{status:"CANCELED",closedAt:now}});
 if(command.count!==1)throw Error("Comanda alterada.");
 }
 await tx.adminAuditLog.create({data:{barberShopId:shop.id,action:"APPOINTMENT_CANCELED",adminEmail:"Portal do cliente",details:{appointmentId:a.id,customerId,source:"CUSTOMER_PORTAL",previousStatus:a.status,newStatus:"CANCELED"}}});
}
