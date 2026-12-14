import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { lockTokenAccount } from "./token-credits";

export type TokenPaymentMethod = "pix"|"creditcard";
export function tokenPaymentConfig() {
 const id=process.env.GROMMA_TOKEN_CELCOIN_ID?.trim(),hash=process.env.GROMMA_TOKEN_CELCOIN_HASH?.trim();
 const confirmHash=process.env.GROMMA_TOKEN_CELCOIN_WEBHOOK_HASH?.trim();
 const mode=process.env.GROMMA_TOKEN_CELCOIN_MODE;
 if(!id||!hash||!confirmHash||!(mode==="live"||mode==="test"))return null;
 const liveMode=mode==="live";
 return {id,hash,confirmHash,liveMode,base:liveMode?"https://api-celcash.celcoin.com.br/v2":"https://api.sandbox.cel.cash/v2"};
}
type Config=NonNullable<ReturnType<typeof tokenPaymentConfig>>;
type RecordValue=Record<string,unknown>;
const object=(value:unknown):RecordValue=>value&&typeof value==="object"&&!Array.isArray(value)?value as RecordValue:{};
export function canCheckout(config:ReturnType<typeof tokenPaymentConfig>,isDemo:boolean) {
 return Boolean(config && config.liveMode!==isDemo);
}
export function tokenPaymentMethod(value:unknown):TokenPaymentMethod|null {
 return value==="pix"||value==="creditcard"?value:null;
}
export function validPaymentWebhook(expected:string,received:unknown,ip:string,liveMode:boolean) {
 if(!expected||typeof received!=="string"||!received||received.length>512)return false;
 const allowed=liveMode?["54.232.59.251","54.232.204.133"]:["54.207.173.93"];
 if(!allowed.includes(ip.trim()))return false;
 return timingSafeEqual(createHash("sha256").update(expected).digest(),createHash("sha256").update(received).digest());
}
function providerId(value:unknown) {
 const str=typeof value==="number"&&Number.isSafeInteger(value)&&value>0?String(value):typeof value==="string"?value:"";
 return /^\d{1,25}$/.test(str)?str:null;
}
export function trustedCheckoutUrl(value:unknown) {
 if(typeof value!=="string")return null;
 try{
  const u=new URL(value);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&["cel.cash","www.cel.cash","sandbox.cel.cash","app.sandbox.cel.cash","app.celcoin.com.br"].includes(u.hostname)?u.toString():null;
 }catch{return null;}
}
async function apiRequest(config:Config,path:string,token:string,options:RequestInit={},timeout=2500){
 const response=await fetch(config.base+path,{...options,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(timeout),
   headers:{"Authorization":token,"Content-Type":"application/json","Accept":"application/json",...options.headers}});
 if(!response.ok)throw Error("Cel Payments HTTP "+response.status);
 return object(await response.json());
}
async function accessToken(config:Config,scope:string,timeout=1800) {
 const response=await apiRequest(config,"/token","Basic "+Buffer.from(config.id+":"+config.hash).toString("base64"),{
  method:"POST",body:JSON.stringify({grant_type:"authorization_code",scope}),
 },timeout);
 if(typeof response.access_token!=="string"||!response.access_token)throw Error("Cel Payments access token unavailable");
 return "Bearer "+response.access_token;
}
export function chargePayload(order:{id:string;tokens:number;amountCents:number;paymentMethod:string},customer:{name:string;document:string;email:string},date=new Date()){
 const method=tokenPaymentMethod(order.paymentMethod),document=customer.document.replace(/\D/g,"");
 if(!method||! /^(?:\d{11}|\d{14})$/.test(document)||!customer.name.trim()||!customer.email.includes("@"))throw Error("Dados cadastrais incompletos");
 const payday=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
 return {myId:order.id,value:order.amountCents,payday,additionalInfo:order.tokens+" tokens Gromma I.A.",mainPaymentMethodId:method,
   Customer:{name:customer.name,document,emails:[customer.email]},
   ...(method==="creditcard"?{PaymentMethodCreditCard:{qtdInstallments:1}}:{PaymentMethodPix:{Deadline:{type:"days",value:1}}})};
}
export async function createTokenCheckout(config:Config,order:{id:string;tokens:number;amountCents:number;paymentMethod:string},customer:{name:string;document:string;email:string}){
 const payload=chargePayload(order,customer);
 const token=await accessToken(config,"charges.write",5000);
 const result=await apiRequest(config,"/charges",token,{method:"POST",body:JSON.stringify(payload)},8000);
 const charge=object(result.Charge),url=trustedCheckoutUrl(charge.paymentLink),chargeId=providerId(charge.galaxPayId);
 if(result.type!==true||!url||!chargeId||charge.myId!==order.id||charge.value!==order.amountCents||charge.mainPaymentMethodId!==order.paymentMethod)throw Error("Invalid Cel Payments checkout");
 return {url,chargeId};
}
type OrderMatch={id:string;amountCents:number;providerChargeId:string|null;paymentMethod:string;liveMode:boolean;paymentId:string|null};
export function classifyCharge(charge:RecordValue,order:OrderMatch){
 const chargeId=providerId(charge.galaxPayId);
 if(!chargeId||chargeId!==order.providerChargeId||charge.myId!==order.id||charge.value!==order.amountCents||charge.mainPaymentMethodId!==order.paymentMethod||charge.payedOutsideGalaxPay===true||!Array.isArray(charge.Transactions))return null;
 const transactions=charge.Transactions.map(object).filter(t=>t.value===order.amountCents&&t.payedOutsideGalaxPay!==true&&providerId(t.galaxPayId));
 const candidates=transactions.map(t=>({t,id:(order.liveMode?"live:":"test:")+providerId(t.galaxPayId)}));
 const match=order.paymentId?candidates.find(x=>x.id===order.paymentId):candidates.find(x=>x.t.status===(order.paymentMethod==="pix"?"payedPix":"captured")||["reversed","chargeback"].includes(String(x.t.status)));
 if(!match)return null;
 if(["reversed","chargeback"].includes(String(match.t.status)))return {state:"REVERSED" as const,paymentId:match.id};
 if(match.t.status===(order.paymentMethod==="pix"?"payedPix":"captured"))return {state:"PAID" as const,paymentId:match.id};
 return null;
}
export async function reconcileTokenPayment(config:Config,orderId:string,manual=false){
 if(!/^[-a-f0-9]{36}$/.test(orderId))return;
 const linked=await prisma.grommaAiTokenOrder.findUnique({where:{id:orderId}});
 if(!linked||linked.liveMode!==config.liveMode||!linked.providerChargeId||linked.status==="REVERSED")return;
 const token=await accessToken(config,"charges.read",manual?5000:1500);
 const response=await apiRequest(config,"/charges?myIds="+encodeURIComponent(orderId),token,{},manual?8000:1800);
 const charges=Array.isArray(response.Charges)?response.Charges.map(object):[];
 const charge=charges.find(c=>c.myId===orderId&&providerId(c.galaxPayId)===linked.providerChargeId);
 if(!charge)throw Error("Cel Payments charge not found");
 await prisma.$transaction(async tx=>{
  await lockTokenAccount(tx,linked.barberShopId);
  const order=await tx.grommaAiTokenOrder.findUniqueOrThrow({where:{id:linked.id}});
  const result=classifyCharge(charge,order);
  if(!result||order.status==="REVERSED"||order.status===result.state)return;
  const duplicate=await tx.grommaAiTokenOrder.findUnique({where:{paymentId:result.paymentId}});
  if(duplicate&&duplicate.id!==order.id)return;
  await tx.grommaAiTokenOrder.update({where:{id:order.id},data:{status:result.state,paymentId:result.paymentId,...(result.state==="PAID"?{paidAt:new Date()}:{reversedAt:new Date()})}});
  await tx.adminAuditLog.create({data:{barberShopId:order.barberShopId,adminEmail:"celcoin-webhook",action:"GROMMA_AI_TOKEN_"+result.state,details:{orderId:order.id,tokens:order.tokens,amountCents:order.amountCents,paymentId:result.paymentId,provider:"CELCOIN"}}});
 });
}
export function webhookReference(body:unknown) {
 const root=object(body);
 if(!["transaction.updateStatus","chargeback.update"].includes(String(root.event)))return null;
 const charge=object(root.Charge),transaction=object(root.Transaction);
 const id=charge.myId??transaction.chargeMyId;
 if(typeof id==="string"&&/^[-a-f0-9]{36}$/.test(id))return {orderId:id,paymentId:null};
 const transactionId=providerId(transaction.galaxPayId);
 return transactionId?{orderId:null,paymentId:transactionId}:null;
}
