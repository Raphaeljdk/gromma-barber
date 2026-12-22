"use server";
import {checkoutSignature,validCheckoutRead} from "@/lib/kiosk-refresh";
import {kioskCatalog,requestKey} from "@/lib/totem-items";
import {prisma} from "@/lib/prisma";
import {revalidatePath} from "next/cache";
import {accessTotem,slots,book,checkin,bookingProfile,arrivals,locateCheckout,type Access,type Identity} from "@/lib/totem-booking";
import {clean,phoneDigits} from "@/lib/totem-config";
import {digits} from "@/lib/totem-booking-model";
const message=(e:unknown)=>e instanceof Error&&e.message.length<180&&!/prisma|invocation|transaction|database|constraint|connection/i.test(e.message)?e.message:"Não foi possível concluir. Atualize os horários ou procure a recepção.";
async function limit(a:Access){await prisma.$transaction(async tx=>{const c=await accessTotem(tx,a),actor="totem:"+c.branch.id;const count=await tx.adminAuditLog.count({where:{barberShopId:c.shop.id,action:"TOTEM_ATTEMPT",adminEmail:actor,createdAt:{gte:new Date(Date.now()-60000)}}});if(count>=15)throw Error("Muitas tentativas. Tente novamente em um minuto.");await tx.adminAuditLog.create({data:{barberShopId:c.shop.id,action:"TOTEM_ATTEMPT",adminEmail:actor,details:{unitId:c.branch.id}}});},{isolationLevel:"Serializable"});}
export async function getSlots(a:Access,s:string,b:string,d:string){try{const c=await accessTotem(prisma,a);return {ok:true as const,data:(await slots(prisma,c,clean(s,80),clean(b,80),clean(d,10))).slots};}catch(e){return {ok:false as const,error:message(e)};}}
export async function confirmBooking(a:Access,i:{identity:Identity;serviceId:string;barberId:string;day:string;time:string}){try{await limit(a);const data=await prisma.$transaction(async tx=>book(tx,await accessTotem(tx,a),{identity:i.identity,serviceId:clean(i.serviceId,80),barberId:clean(i.barberId,80),day:clean(i.day,10),time:clean(i.time,5)}),{isolationLevel:"Serializable"});revalidatePath("/erp/"+encodeURIComponent(a.tenant)+"/agenda");return {ok:true as const,data};}catch(e){return {ok:false as const,error:message(e)};}}
export async function confirmCheckin(a:Access,i:{phone:string;cpf:string;code:string}){try{await limit(a);await prisma.$transaction(async tx=>checkin(tx,await accessTotem(tx,a),phoneDigits(clean(i.phone,40)),digits(clean(i.cpf,20)),clean(i.code,80)),{isolationLevel:"Serializable"});revalidatePath("/erp/"+encodeURIComponent(a.tenant)+"/agenda");return {ok:true as const};}catch(e){return {ok:false as const,error:message(e)};}}

export async function listArrivals(a:Access,i:{phone:string;cpf:string}){try{await limit(a);const data=await prisma.$transaction(async tx=>arrivals(tx,await accessTotem(tx,a),phoneDigits(clean(i.phone,40)),digits(clean(i.cpf,20))),{isolationLevel:"Serializable"});return {ok:true as const,data};}catch(e){return {ok:false as const,error:message(e)};}}

export async function findCheckout(a:Access,i:{phone:string;cpf:string;password:string;request?:{revision:string;code:string;price:number}}){
 try{
  await limit(a);
  const data=await prisma.$transaction(async tx=>{
   const c=await accessTotem(tx,a);
   const command=await locateCheckout(tx,c,phoneDigits(clean(i.phone,40)),digits(clean(i.cpf,20)),i.password);
   const current=await tx.serviceCommand.findFirstOrThrow({where:{id:command.id,unitId:c.branch.id,barberShopId:c.shop.id,status:"OPEN"},select:{id:true,updatedAt:true,customerId:true,appointmentId:true,barberShopId:true,unitId:true}});
   const revision=requestKey(current),catalog=await kioskCatalog(tx,c.shop.id,c.branch.id);
   if(i.request){
    const item=catalog.find(x=>x.code===i.request?.code);
    if(!item||revision!==i.request.revision||item.price!==i.request.price)throw Error("Comanda ou catálogo alterado. Consulte novamente.");
    await tx.adminAuditLog.upsert({where:{id:revision},update:{},create:{id:revision,action:"TOTEM_ITEM_REQUEST",adminEmail:"Totem",barberShopId:c.shop.id,details:{...item,unitId:c.branch.id}}});
   }
   const request=await tx.adminAuditLog.findFirst({where:{id:revision,action:"TOTEM_ITEM_REQUEST",barberShopId:c.shop.id},select:{details:true}});
   const expires=Date.now()+60000;
   const {counterUnit,advanceOf}=await import("@/lib/counter");
   const advance=await advanceOf(tx,c.shop.id,current.appointmentId);
   const charge=counterUnit(a.tenant,a.unit,c.ws.unitPolicies[a.unit]?.legalDocument)?checkoutSignature({...current,id:"charge:"+current.id},expires):"";
   return {...command,expires,advance,charge,tipProof:checkoutSignature({...current,id:"tip:"+current.id},expires),feedback:checkoutSignature({...current,id:"review:"+current.id},expires),signature:checkoutSignature(current,expires),catalog,revision,pending:request?String((request.details as {name:string}).name):null};
  },{isolationLevel:"Serializable"});
  if(i.request)revalidatePath("/erp/"+encodeURIComponent(a.tenant)+"/comandas");
  return {ok:true as const,data};
 }catch{return {ok:false as const,error:"Confira o acesso ao portal e a comanda ou procure a recepção."};}
}
export async function lookupBooking(a:Access,i:{phone:string;cpf:string}){try{await limit(a);const data=await prisma.$transaction(async tx=>bookingProfile(tx,await accessTotem(tx,a),phoneDigits(clean(i.phone,40)),digits(clean(i.cpf,20))),{isolationLevel:"Serializable"});return {ok:true as const,data};}catch(e){return {ok:false as const,error:message(e)};}}

// Read-only capability issued after portal authentication. Never renew it on polling.
export async function refreshCheckout(a:Access,id:string,expires:number,signature:string,revision:string){
 if(typeof id!=="string"||!id||id.length>128||!Number.isSafeInteger(expires)||expires<=Date.now()||typeof signature!=="string"||!/^[a-f0-9]{64}$/.test(signature))return null;
 return prisma.$transaction(async tx=>{
  const c=await accessTotem(tx,a);
  const row=await tx.serviceCommand.findFirst({where:{id,unitId:c.branch.id,barberShopId:c.shop.id,status:"OPEN"}});
  if(!row||!validCheckoutRead(row,expires,signature))return null;
  const next=requestKey(row);
  const request=await tx.adminAuditLog.findFirst({where:{id:next,action:"TOTEM_ITEM_REQUEST",barberShopId:c.shop.id},select:{details:true}});
  if(next===revision&&request)return undefined;
  const items=await tx.commandItem.findMany({where:{commandId:id}});
  return {revision:next,pending:request?String((request.details as {name:string}).name):null,
   total:Number(row.total),subtotal:Number(row.subtotal),discount:Number(row.discount),
   items:items.map(item=>({id:item.id,description:item.description,unitPrice:Number(item.unitPrice),quantity:Number(item.quantity),total:Number(item.total)}))};
 },{isolationLevel:"RepeatableRead"});
}

// Separate from the read-only refresh credential. Only accept one rating for a settled command.
export async function rateVisit(a:Access,id:string,expires:number,proof:string,score:number){
 if(!Number.isInteger(score)||score<1||score>5||typeof id!=="string"||!id||id.length>128||!proof||expires<=Date.now())return false;
 try{
  await limit(a);
  return await prisma.$transaction(async tx=>{
   const c=await accessTotem(tx,a);
   const row=await tx.serviceCommand.findFirst({where:{id,unitId:c.branch.id,barberShopId:c.shop.id,status:"CLOSED",closedAt:{not:null}},include:{appointment:{select:{barberId:true}}}});
   if(!row||!row.customerId||!row.appointmentId||!validCheckoutRead({...row,id:"review:"+id},expires,proof)||!c.ws.commandPayments.some(p=>p.commandId===id))return false;
   await tx.centralItem.create({data:{shop:c.shop.id,kind:"rating",subject:id,actor:row.appointment?.barberId||"unassigned",data:JSON.stringify({score})}});
   return true;
  },{isolationLevel:"Serializable"});
 }catch{return false}
}

export async function suggestTip(a:Access,id:string,expires:number,proof:string,cents:number){
 if(!Number.isSafeInteger(cents)||cents<0||!proof||typeof id!=="string"||id.length>128||expires<=Date.now())return false;
 try{
  await limit(a);
  return await prisma.$transaction(async tx=>{
    const c=await accessTotem(tx,a);
    const row=await tx.serviceCommand.findFirst({where:{id,unitId:c.branch.id,barberShopId:c.shop.id,status:"OPEN"}});
    if(!row?.customerId||!row.appointmentId||!validCheckoutRead({...row,id:"tip:"+id},expires,proof)||cents>Math.round(Number(row.total)*100))return false;
    const key={shop:c.shop.id,kind:"tip",subject:id},data=JSON.stringify({cents});
    await tx.centralItem.upsert({where:{shop_kind_subject:key},create:{...key,actor:row.customerId,data},update:{data,created:new Date()}});
    return true;
  },{isolationLevel:"Serializable"});
 }catch{return false}
}

export async function payAtKiosk(a:Access,id:string,expires:number,proof:string,method:"PIX"|"DEBIT"|"CREDIT",expected:number,tip:number){
 try{
 await limit(a);
 const {beginCounter}=await import("@/lib/counter");
 return await beginCounter(a,id,expires,proof,method,expected,tip);
 }catch{return null}
}
