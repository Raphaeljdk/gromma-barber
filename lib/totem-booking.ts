import {verifyPassword} from "@/lib/customer-portal-auth";
import type {Prisma} from "@prisma/client";
import { unitHours } from "@/lib/unit-hours";
import {readWorkspace} from "@/lib/erp-workspace";
import {readTotems,validTotemToken,validRequestDay,clean,phoneDigits} from "@/lib/totem-config";
import {dayKey} from "@/lib/customer-reports-model";
import {effectiveServiceMinutes} from "@/lib/service-scheduling";
import {hasAgendaBlock,withinUnitHours,parseAgendaInput} from "@/lib/agenda-availability";
import {professionalCanServeAt} from "@/lib/professional-profile";
import {noShowUntil,unitPolicy} from "@/lib/unit-operations-policy";
import {validCpf,digits,normalizedName,timeLabel,overlap} from "@/lib/totem-booking-model";
export type Access={tenant:string;unit:string;token:string};
export type Identity={name:string;phone:string;cpf:string;email:string;birthDate:string;mode:"new"|"existing"|"booking"};
const occupied=()=>({in:["SCHEDULED","CONFIRMED","CHECKED_IN","IN_SERVICE"] as ("SCHEDULED"|"CONFIRMED"|"CHECKED_IN"|"IN_SERVICE")[]});
export async function accessTotem(tx:Prisma.TransactionClient,a:Access){
 const tenant=clean(a.tenant,80).toUpperCase(),unit=clean(a.unit,80),token=a.token;
 if(typeof token!=="string"||!validTotemToken(token))throw Error("Link indisponível.");
 const shop=await tx.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,tradeName:true,status:true,accessReleased:true,activePlan:true,requestedPlan:true,enabledFeatures:true}});
 const cfg=shop?readTotems(shop.enabledFeatures)[unit]:null;
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(shop.activePlan??shop.requestedPlan)!=="PRO"||!cfg?.enabled||cfg.token!==token)throw Error("Link indisponível.");
 const branch=await tx.barberShopUnit.findFirst({where:{id:unit,barberShopId:shop.id,active:true},select:{id:true,name:true}});
 if(!branch)throw Error("Link indisponível.");
 return {shop,branch,cfg,ws:readWorkspace(shop.enabledFeatures)};
}
type Ctx=Awaited<ReturnType<typeof accessTotem>>;
export async function catalog(tx:Prisma.TransactionClient,c:Ctx){
 const [services,users]=await Promise.all([tx.service.findMany({where:{barberShopId:c.shop.id,active:true},select:{id:true,name:true,price:true,durationMinutes:true},orderBy:{name:"asc"}}),tx.shopUser.findMany({where:{barberShopId:c.shop.id,active:true,role:{in:["OWNER","MANAGER","BARBER"]},OR:[{unitId:c.branch.id},{unitId:null}]},select:{id:true,name:true},orderBy:{name:"asc"}})]);
 return {services:services.map(s=>({id:s.id,name:s.name,price:Number(s.price),duration:effectiveServiceMinutes(s.durationMinutes,c.ws.serviceCatalogSettings[s.id])})).filter(s=>!c.ws.serviceCatalogSettings[s.id]?.hidden&&s.duration>0&&s.duration<=600),users};
}
export async function slots(tx:Prisma.TransactionClient,c:Ctx,serviceId:string,barberId:string,day:string,now=new Date()){
 if(!validRequestDay(day,dayKey(now)))throw Error("Escolha uma data válida.");
 const {services,users}=await catalog(tx,c),service=services.find(s=>s.id===serviceId),people=users.filter(u=>!barberId||u.id===barberId);
 if(!service||!people.length)throw Error("Serviço ou profissional indisponível.");
 const start=new Date(day+"T00:00:00-03:00"),end=new Date(start.getTime()+86400000);
 const appts=await tx.appointment.findMany({where:{barberShopId:c.shop.id,barberId:{in:people.map(p=>p.id)},status:occupied(),startsAt:{lt:end},OR:[{endsAt:{gt:start}},{endsAt:null}]},select:{barberId:true,startsAt:true,endsAt:true}});
 const {ws}=c,step=Number.isInteger(ws.settings.slotMinutes)&&ws.settings.slotMinutes>=5&&ws.settings.slotMinutes<=120?ws.settings.slotMinutes:30;
 const out:{time:string;barberId:string;barberName:string}[]=[];
 const h=unitHours(ws,c.branch.id);
 for(let m=h.openMinute;m+service.duration<=h.closeMinute;m+=step){
 const time=timeLabel(m),from=parseAgendaInput(day+"T"+time);if(!from||from<=now)continue;const to=new Date(from.getTime()+service.duration*60000);
 for(const p of people){if(!withinUnitHours(ws,c.branch.id,from,to)||hasAgendaBlock(ws.agendaBlocks,p.id,from,to,c.branch.id)||!professionalCanServeAt(ws.professionalProfiles[p.id],from,to,[service.id])||appts.some(a=>a.barberId===p.id&&overlap(from,to,a)))continue;out.push({time,barberId:p.id,barberName:p.name});}
 }return {service,slots:out};
}
async function phoneMatches(tx:Prisma.TransactionClient,c:Ctx,phone:string){
 const local=phoneDigits(phone),international="55"+local;
 return tx.$queryRaw<{id:string;name:string;cpf:string|null;active:boolean}[]>`SELECT id,name,cpf,active FROM "Customer" WHERE "barberShopId"=${c.shop.id} AND (regexp_replace(coalesce(phone,''),'[^0-9]','','g') IN (${local},${international}) OR regexp_replace(coalesce(whatsapp,''),'[^0-9]','','g') IN (${local},${international})) LIMIT 3`;
}
async function cpfMatches(tx:Prisma.TransactionClient,c:Ctx,cpf:string){
 return tx.$queryRaw<{id:string;name:string;cpf:string|null;active:boolean}[]>`SELECT id,name,cpf,active FROM "Customer" WHERE "barberShopId"=${c.shop.id} AND regexp_replace(coalesce(cpf,''),'[^0-9]','','g')=${cpf} LIMIT 3`;
}
export async function bookingProfile(tx:Prisma.TransactionClient,c:Ctx,phone:string,cpf:string){
 if(phone ? !/^\d{10,11}$/.test(phone)||!!cpf : !validCpf(cpf))throw Error("Confira o telefone ou CPF.");
 const rows=phone?await phoneMatches(tx,c,phone):await cpfMatches(tx,c,cpf);
 if(!rows.length)return null;
 if(rows.length!==1||!rows[0].active)throw Error("Procure a recepção para validar seu cadastro.");
 return rows[0].name.trim().slice(0,2)+"•••";
}
async function identifyCustomer(tx:Prisma.TransactionClient,c:Ctx,phone:string,cpf:string){
 const phoneOk=/^\d{10,11}$/.test(phone),cpfOk=validCpf(cpf);
 if(phoneOk===cpfOk)throw Error("Escolha telefone com DDD ou CPF válido.");
 const matches=phoneOk?await phoneMatches(tx,c,phone):await cpfMatches(tx,c,cpf);
 const ids=matches.filter(x=>x.active).map(x=>x.id);
 if(ids.length!==1)throw Error("Não foi possível validar um cadastro único. Procure a recepção.");
 return ids[0];
}
async function ensureCommand(tx:Prisma.TransactionClient,c:Ctx,appointmentId:string){
 const a=await tx.appointment.findFirst({where:{id:appointmentId,barberShopId:c.shop.id,unitId:c.branch.id},include:{command:true,service:{select:{name:true,price:true}}}});
 if(!a||["CANCELED","NO_SHOW"].includes(a.status))throw Error("Agendamento indisponível.");
 if(a.command)return a.command;
 const lines=c.ws.bookedServices.find(v=>v.appointmentId===a.id)?.services??(a.service?[{name:a.service.name,price:Number(a.service.price)}]:[]);
 if(!lines.length)throw Error("Agendamento sem serviços. Procure a recepção.");
 const total=lines.reduce((sum,line)=>sum+Math.round(Number(line.price)*100),0)/100;
 return tx.serviceCommand.create({data:{barberShopId:c.shop.id,unitId:c.branch.id,customerId:a.customerId,appointmentId:a.id,status:"OPEN",subtotal:total,discount:0,total,items:{create:lines.map(line=>({kind:"SERVICE",description:line.name,quantity:1,unitPrice:line.price,total:line.price}))}}});
}
async function customer(tx:Prisma.TransactionClient,c:Ctx,i:Identity){
 const name=clean(i.name,120),phone=phoneDigits(clean(i.phone,40)),cpf=digits(clean(i.cpf,20));
 if(name.length<3||(phone&&!/^\d{10,11}$/.test(phone))||(cpf&&!validCpf(cpf))||(!phone&&!cpf)||!["new","existing","booking"].includes(i.mode))throw Error("Informe nome e telefone com DDD ou CPF válido.");
 const matches=phone?await phoneMatches(tx,c,phone):await cpfMatches(tx,c,cpf);
 const same=matches.filter(x=>x.active&&normalizedName(x.name)===normalizedName(name)&&(!cpf||!x.cpf||digits(x.cpf)===cpf));
 if(matches.length){if(i.mode==="new"||same.length!==1)throw Error("Não foi possível validar o cadastro. Confira nome, telefone e CPF ou procure a recepção.");return same[0].id;}
 if(i.mode==="existing")throw Error("Cadastro não validado. Confira os dados ou procure a recepção.");
 if(cpf&&(await cpfMatches(tx,c,cpf)).length)throw Error("Cadastro não validado. Procure a recepção.");
 if(!phone)throw Error("Para um novo cadastro, informe também o telefone com DDD.");
 const email=clean(i.email,180),birth=clean(i.birthDate,10),birthDate=birth?new Date(birth+"T12:00:00Z"):null;
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("E-mail inválido.");
 if(birthDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||!Number.isFinite(birthDate.getTime())||birthDate.toISOString().slice(0,10)!==birth||birthDate>new Date()))throw Error("Data de nascimento inválida.");
 return (await tx.customer.create({data:{barberShopId:c.shop.id,unitId:c.branch.id,name,phone,whatsapp:phone,cpf:cpf||null,email:email||null,birthDate,notes:"Origem: Totem"},select:{id:true}})).id;
}
export async function book(tx:Prisma.TransactionClient,c:Ctx,i:{identity:Identity;serviceId:string;barberId:string;day:string;time:string}){
 const {service,slots:available}=await slots(tx,c,i.serviceId,i.barberId,i.day),slot=available.find(s=>s.time===i.time&&s.barberId===i.barberId);
 if(!slot)throw Error("Horário indisponível. Selecione outro horário.");
 const start=parseAgendaInput(i.day+"T"+i.time)!,end=new Date(start.getTime()+service.duration*60000),customerId=await customer(tx,c,i.identity);
 const hours=unitPolicy(c.ws,c.branch.id).noShowBlockHours;
 if(hours>0){const last=await tx.appointment.findFirst({where:{barberShopId:c.shop.id,unitId:c.branch.id,customerId,status:"NO_SHOW"},orderBy:{updatedAt:"desc"},select:{updatedAt:true}});const until=last?noShowUntil(last.updatedAt,hours):null;if(until&&until>new Date())throw Error("Agendamento indisponível. Procure a recepção.");}
 if(await tx.appointment.findFirst({where:{barberShopId:c.shop.id,status:occupied(),startsAt:{lt:end},AND:[{OR:[{endsAt:{gt:start}},{endsAt:null}]},{OR:[{barberId:slot.barberId},{customerId}]}]},select:{id:true}}))throw Error("Horário indisponível. Selecione outro.");
 const a=await tx.appointment.create({data:{barberShopId:c.shop.id,unitId:c.branch.id,customerId,barberId:slot.barberId,serviceId:service.id,startsAt:start,endsAt:end,status:"CONFIRMED",source:"TOTEM",notes:"Agendamento pelo totem"},select:{id:true}});
 await ensureCommand(tx,c,a.id);
 await tx.adminAuditLog.create({data:{barberShopId:c.shop.id,action:"APPOINTMENT_CREATED",adminEmail:"Totem",details:{appointmentId:a.id,customerId,unitId:c.branch.id,barberId:slot.barberId,scheduledAt:start.toISOString(),newStatus:"CONFIRMED",performedVia:"TOTEM"}}});
 return {code:a.id,service:service.name,professional:slot.barberName,day:i.day,time:i.time};
}
export async function arrivals(tx:Prisma.TransactionClient,c:Ctx,phone:string,cpf:string){
 const customerId=await identifyCustomer(tx,c,phone,cpf);
 const start=new Date(dayKey(new Date())+"T00:00:00-03:00");
 const rows=await tx.appointment.findMany({
  where:{barberShopId:c.shop.id,unitId:c.branch.id,customerId,status:{in:["SCHEDULED","CONFIRMED"]},startsAt:{gte:start,lt:new Date(+start+86400000)}},
  orderBy:{startsAt:"asc"},
  select:{id:true,startsAt:true,customer:{select:{name:true}},service:{select:{name:true}},barber:{select:{name:true}}}
 });
 return rows.map(r=>({id:r.id,label:[r.customer?.name.split(" ")[0],r.startsAt.toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"}),r.service?.name,r.barber?.name,c.branch.name].filter(Boolean).join(" · ")}));
}
export async function checkin(tx:Prisma.TransactionClient,c:Ctx,phone:string,cpf:string,code:string){
 const customerId=await identifyCustomer(tx,c,phone,cpf);
 const now=new Date(),start=new Date(dayKey(now)+"T00:00:00-03:00"),end=new Date(start.getTime()+86400000);
 const found=await tx.appointment.findMany({where:{barberShopId:c.shop.id,unitId:c.branch.id,customerId,status:{in:["SCHEDULED","CONFIRMED","CHECKED_IN"]},startsAt:{gte:start,lt:end},...(code?{id:code}:{})},select:{id:true,status:true,startsAt:true,endsAt:true,customerId:true,barberId:true}});
 const eligible=found.filter(row=>row.id===code);
 if(eligible.length!==1)throw Error("Não foi possível realizar check-in. Confira os dados e se o agendamento é de hoje ou procure a recepção.");
 const a=eligible[0];if(a.status==="CHECKED_IN")throw Error("Check-in já realizado.");await ensureCommand(tx,c,a.id);
 const updated=await tx.appointment.updateMany({where:{id:a.id,barberShopId:c.shop.id,unitId:c.branch.id,startsAt:{gte:start,lt:end},status:{in:["SCHEDULED","CONFIRMED"]}},data:{status:"CHECKED_IN"}});
 if(updated.count!==1)throw Error("Atendimento alterado. Procure a recepção.");
 await tx.adminAuditLog.create({data:{barberShopId:c.shop.id,action:"APPOINTMENT_STATUS_CHANGED",adminEmail:"Totem",details:{appointmentId:a.id,customerId:a.customerId,unitId:c.branch.id,barberId:a.barberId,previousStatus:a.status,newStatus:"CHECKED_IN",performedVia:"TOTEM"}}});
}

export async function locateCheckout(tx:Prisma.TransactionClient,c:Ctx,phone:string,cpf:string,password:string){
 const owner=await identifyCustomer(tx,c,phone,cpf);
 const account=await tx.customerPortalAccount.findFirst({where:{barberShopId:c.shop.id,customerId:owner},select:{passwordHash:true}});
 if(!password||password.length>128||!await verifyPassword(password,account?.passwordHash)||!account)throw Error("Valide seu acesso ao portal ou procure a recepção.");
 const customerId=owner;
 const fail=()=>Error("Não foi possível localizar uma comanda única. Procure a recepção.");
 const start=new Date(dayKey(new Date())+"T00:00:00-03:00"),end=new Date(start.getTime()+86400000);
 const where:Prisma.ServiceCommandWhereInput={barberShopId:c.shop.id,unitId:c.branch.id,status:"OPEN",OR:[
   {appointment:{customerId,status:{in:["CHECKED_IN","IN_SERVICE","COMPLETED"]},startsAt:{lt:end}}},
   {appointment:{customerId,startsAt:{gte:start,lt:end},status:{in:["SCHEDULED","CONFIRMED"]}}},
   {customerId,appointmentId:null}
 ]};
 let commands=await tx.serviceCommand.findMany({where,include:{items:true},take:2});
 if(!commands.length){
  const appointments=await tx.appointment.findMany({where:{barberShopId:c.shop.id,unitId:c.branch.id,customerId,startsAt:{gte:start,lt:end},status:{in:["CHECKED_IN","IN_SERVICE","COMPLETED"]},command:null},select:{id:true},take:2});
  if(appointments.length!==1)throw fail();
  await ensureCommand(tx,c,appointments[0].id);
  commands=await tx.serviceCommand.findMany({where,include:{items:true},take:2});
 }
 if(commands.length!==1)throw fail();
 const command=commands[0];
 return {id:command.id,total:Number(command.total),subtotal:Number(command.subtotal),discount:Number(command.discount),items:command.items.map(item=>({id:item.id,description:item.description,unitPrice:Number(item.unitPrice),quantity:Number(item.quantity),total:Number(item.total)}))};
}
