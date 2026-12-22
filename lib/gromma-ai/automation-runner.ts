import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readWorkspace } from "@/lib/erp-workspace";
import { readGrommaAiSettings } from "./barbershop-settings";
import { readAutomationConfig, inSendWindow, type AutomationKind } from "./automation-config";
import { resolvedMetaConnections, claimDelivery, finishDelivery, sendMeta, contactPhone, findVerifiedCustomer, type MetaConnection } from "./meta";
import { businessDay, dayDifference, delinquencyCycle } from "./policy";
import { showDate, type AppointmentOperation } from "./customer-actions";
import { effectiveClubMember } from "@/lib/club-lifecycle";

export async function runGrommaAutomations(now=new Date(),recoveryOnly=false){
 let accepted=0,failed=0,skipped=0, budget=10;
 if(process.env.GROMMA_AI_AUTOMATIONS_ENABLED!=="true")return {accepted,failed,skipped,disabled:true};
 for(const conn of await resolvedMetaConnections()){
  if(budget<=0)break;
  const shop=await prisma.barberShop.findFirst({where:{id:conn.shopId,status:"APPROVED",accessReleased:true,isDemo:false}});
  if(!shop)continue;
  const w=readWorkspace(shop.enabledFeatures),flags={...readGrommaAiSettings(shop.enabledFeatures).automations},config=readAutomationConfig(shop.enabledFeatures);
  if(recoveryOnly){
   if(!flags.delinquency||!config.templates.delinquency||!await prisma.centralItem.findFirst({where:{shop:shop.id,kind:"recovery",subject:"club",data:'{"enabled":true}'}}))continue;
   flags.confirmAppointments=false;flags.birthdayGreetings=false;flags.serviceRepurchase=false;flags.winback=false;
  }
  const day=businessDay(now,w.businessTimeZone);
  const send=async(customer:{id:string;name:string;phone:string|null;whatsapp:string|null},kind:AutomationKind,key:string,params:string[],appointment?:AppointmentOperation)=>{
   if(budget<=0||!config.templates[kind])return;
   if(kind!=="confirmation"&&!inSendWindow(now,w.businessTimeZone,config.sendStartHour,config.sendEndHour))return;
   const phone=contactPhone(customer);
   if(!phone)return;
   const identity=await findVerifiedCustomer(shop.id,phone);
   if(identity.customer?.id!==customer.id)return;
   const consent=await prisma.grommaAiContact.findUnique({where:{barberShopId_phone:{barberShopId:shop.id,phone}}});
   const marketing=["birthday","winback","repurchase"].includes(kind);
   if(!(marketing?consent?.marketingConsent:consent?.utilityConsent)){skipped++;return;}
   const already=await prisma.grommaAiDelivery.findUnique({where:{barberShopId_key:{barberShopId:shop.id,key}}});
   if(already)return;
   let conversation=null;
   if(appointment){
    const whatsappKey=shop.id+":"+phone;
    conversation=await prisma.grommaAiConversation.upsert({where:{whatsappKey},create:{barberShopId:shop.id,whatsappKey,customerPhone:phone,customerId:customer.id},update:{}});
    if(conversation.status!=="BOT"||conversation.pendingBooking||conversation.pendingOperation||conversation.processingUntil&&conversation.processingUntil>now)return;
    const fresh=await prisma.appointment.findFirst({where:{id:appointment.appointmentId,barberShopId:shop.id,customerId:customer.id,updatedAt:new Date(appointment.originalUpdatedAt),status:{in:["SCHEDULED","CONFIRMED"]}}});
    if(!fresh)return;
   }
   const claim=await claimDelivery(shop.id,key,kind);
   if(!claim)return;
   budget--;
   try{
    if(conversation){
      const reserved=await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,status:"BOT",pendingOperation:{equals:Prisma.DbNull},pendingBooking:{equals:Prisma.DbNull},OR:[{processingUntil:null},{processingUntil:{lt:now}}]},data:{pendingOperation:appointment as unknown as Prisma.InputJsonValue,customerId:customer.id}});
      if(!reserved.count){await finishDelivery(claim.id,"SKIPPED");return;}
    }
    const freshConsent=await prisma.grommaAiContact.findUnique({where:{barberShopId_phone:{barberShopId:shop.id,phone}}});
    if(!(marketing?freshConsent?.marketingConsent:freshConsent?.utilityConsent)){
      if(conversation)await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,pendingOperation:{equals:appointment as unknown as Prisma.InputJsonValue}},data:{pendingOperation:Prisma.DbNull}});
      await finishDelivery(claim.id,"SKIPPED");return;
    }
    const providerId=await sendMeta(conn as MetaConnection,phone,{type:"template",template:{name:config.templates[kind],language:{code:"pt_BR"},components:[{type:"body",parameters:params.map(text=>({type:"text",text:text.replace(/[\n\r\t]/g," ").slice(0,300)}))}]}});
    await finishDelivery(claim.id,"ACCEPTED",providerId);accepted++;
   }catch{
    // Uncertain provider outcome: never retry automatically and risk duplicate paid messages.
    if(conversation)await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,pendingOperation:{equals:appointment as unknown as Prisma.InputJsonValue}},data:{pendingOperation:Prisma.DbNull,status:"HUMAN"}});
    await finishDelivery(claim.id,"FAILED");failed++;
   }
  };
  // Visit reminders are prioritized; a 5-minute scheduler gives a 2-hour lead time.
  if(flags.confirmAppointments){
   const appointments=await prisma.appointment.findMany({where:{barberShopId:shop.id,status:{in:["SCHEDULED","CONFIRMED"]},startsAt:{gt:new Date(now.getTime()+115*60000),lte:new Date(now.getTime()+120*60000)},customer:{active:true}},include:{customer:true,service:true},take:100});
   for(const a of appointments)if(a.customer)await send(a.customer,"confirmation","confirm:"+a.id+":"+a.startsAt.toISOString(),[a.customer.name,showDate(a.startsAt),a.service?.name||"Atendimento"],{kind:"confirm",appointmentId:a.id,originalStartsAt:a.startsAt.toISOString(),originalUpdatedAt:a.updatedAt.toISOString()});
  }
  if(budget<=0)break;
  // Only customers who have explicitly opted in are read for campaigns.
  const contacts=await prisma.grommaAiContact.findMany({where:{barberShopId:shop.id,OR:[{utilityConsent:true},{marketingConsent:true}]},take:2000});
  for(const contact of contacts){
   if(budget<=0)break;
   const identity=await findVerifiedCustomer(shop.id,contact.phone);
   if(!identity.customer)continue;
   const customer=await prisma.customer.findFirst({where:{id:identity.customer.id,barberShopId:shop.id,active:true}});
   if(!customer)continue;
   if(flags.birthdayGreetings&&contact.marketingConsent&&config.birthdayMessage&&customer.birthDate&&customer.birthDate.toISOString().slice(5,10)===day.slice(5,10))
     await send(customer,"birthday","birthday:"+customer.id+":"+day,[customer.name,config.birthdayMessage]);
   if(flags.delinquency&&contact.utilityConsent){
    const memberIds=w.clubMembers.map(m=>effectiveClubMember(m,now)).filter(m=>m.customerId===customer.id&&m.status!=="CANCELED").map(m=>m.id);
    const charges=w.clubCharges.filter(c=>c.customerId===customer.id&&memberIds.includes(c.memberId));
    const entries=await prisma.financialEntry.findMany({where:{barberShopId:shop.id,id:{in:charges.map(c=>c.entryId)},status:"PENDING",type:"RECEIVABLE",category:"Clube de assinaturas",dueDate:{lt:now}}});
    for(const entry of entries){
     if(!entry.dueDate)continue;
     const days=dayDifference(day,businessDay(entry.dueDate,w.businessTimeZone)),cycle=delinquencyCycle(days);
     if(cycle===null)continue;
     // Check current payment status again before contacting.
     const pending=await prisma.financialEntry.findFirst({where:{id:entry.id,barberShopId:shop.id,status:"PENDING"}});
     if(pending)await send(customer,"delinquency","debt:"+entry.id+":"+cycle,[customer.name,new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(entry.amount)),showDate(entry.dueDate).split(" ")[0]]);
    }
   }
   if(!contact.marketingConsent||(!flags.winback&&!flags.serviceRepurchase))continue;
   const upcoming=await prisma.appointment.findFirst({where:{barberShopId:shop.id,customerId:customer.id,startsAt:{gt:now},status:{in:["SCHEDULED","CONFIRMED","CHECKED_IN","IN_SERVICE"]}}});
   if(upcoming)continue;
   const visits=await prisma.appointment.findMany({where:{barberShopId:shop.id,customerId:customer.id,status:"COMPLETED"},orderBy:{startsAt:"desc"},take:250,include:{service:true}});
   const last=visits[0];
   if(flags.winback&&last){
    const inactive=dayDifference(day,businessDay(last.startsAt,w.businessTimeZone));
    if(config.followupDays.includes(inactive))await send(customer,"winback","winback:"+customer.id+":"+last.id+":"+inactive,[customer.name,String(inactive)]);
   }
   if(flags.serviceRepurchase){
    const seenServices=new Set<string>();
    for(const visit of visits){
     const items=w.bookedServices.find(b=>b.appointmentId===visit.id)?.services|| (visit.service?[visit.service]:[]);
     for(const service of items){
      if(seenServices.has(service.id))continue;seenServices.add(service.id);
      const interval=w.serviceCatalogSettings[service.id]?.repurchaseDays;
      if(interval&&dayDifference(day,businessDay(visit.startsAt,w.businessTimeZone))===interval){
       const active=await prisma.service.findFirst({where:{id:service.id,barberShopId:shop.id,active:true}});
       if(active&&!w.serviceCatalogSettings[service.id]?.hidden)await send(customer,"repurchase","service:"+customer.id+":"+service.id+":"+visit.id,[customer.name,active.name]);
      }
     }
    }
    const commands=await prisma.serviceCommand.findMany({where:{barberShopId:shop.id,customerId:customer.id,status:"CLOSED",closedAt:{not:null}},include:{items:true},orderBy:{closedAt:"desc"},take:250});
    const seenProducts=new Set<string>();
    const productByItem=new Map(w.productLines.map(p=>[p.itemId,p.productId]));
    for(const command of commands)for(const item of command.items){
     const productId=productByItem.get(item.id);
     if(!productId||seenProducts.has(productId))continue;seenProducts.add(productId);
     const interval=config.productRepurchaseDays[productId];
     if(interval&&command.closedAt&&dayDifference(day,businessDay(command.closedAt,w.businessTimeZone))===interval){
      const product=await prisma.product.findFirst({where:{id:productId,barberShopId:shop.id,active:true}});
      if(product)await send(customer,"repurchase","product:"+customer.id+":"+productId+":"+command.id,[customer.name,product.name]);
     }
    }
   }
  }
 }
 return {accepted,failed,skipped};
}
