import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { lockTokenAccount } from "./token-credits";

export function tokenPaymentConfig() {
 const token=process.env.GROMMA_TOKEN_MP_ACCESS_TOKEN?.trim();
 const secret=process.env.GROMMA_TOKEN_MP_WEBHOOK_SECRET?.trim();
 const mode=process.env.GROMMA_TOKEN_MP_MODE;
 try {
  const url=new URL(process.env.GROMMA_TOKEN_PUBLIC_URL||"");
  if(!token||!secret||!(mode==="live"||mode==="test")||url.protocol!=="https:"||url.username||url.password)return null;
  return {token,secret,liveMode:mode==="live",origin:url.origin};
 } catch{return null;}
}
export function canCheckout(config:ReturnType<typeof tokenPaymentConfig>,isDemo:boolean) {
 return Boolean(config && config.liveMode!==isDemo);
}
export function validPaymentSignature(secret:string,id:string,requestId:string,signature:string) {
 if(!secret||!/^\d{1,30}$/.test(id)||!requestId||requestId.length>200)return false;
 const parts=Object.fromEntries(signature.split(",").map(s=>s.trim().split("=",2)));
 if(!/^\d{1,20}$/.test(parts.ts||"")||! /^[a-f0-9]{64}$/i.test(parts.v1||""))return false;
 const digest=createHmac("sha256",secret).update(`id:${id};request-id:${requestId};ts:${parts.ts};`).digest();
 return timingSafeEqual(digest,Buffer.from(parts.v1,"hex"));
}
type Config=NonNullable<ReturnType<typeof tokenPaymentConfig>>;
async function mpRequest(path:string,config:Config,options:RequestInit={}){
 const response=await fetch("https://api.mercadopago.com"+path,{
  ...options,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000),
  headers:{Authorization:"Bearer "+config.token,"Content-Type":"application/json",...options.headers},
 });
 if(!response.ok)throw Error("Mercado Pago request failed: "+response.status);
 return response.json();
}
export function trustedCheckoutUrl(value:unknown) {
 if(typeof value!=="string")return null;
 try {
  const u=new URL(value);
  return u.protocol==="https:"&&!u.username&&!u.password&&["www.mercadopago.com.br","www.mercadopago.com","sandbox.mercadopago.com.br","sandbox.mercadopago.com"].includes(u.hostname)&&!u.port?u.toString():null;
 }catch{return null;}
}
export async function createTokenCheckout(config:Config,order:{id:string;tokens:number;amountCents:number},tenantCode:string){
 const back=config.origin+"/erp/"+encodeURIComponent(tenantCode)+"/gromma-ia?ok=token-checkout";
 const preference=await mpRequest("/checkout/preferences",config,{method:"POST",body:JSON.stringify({
  items:[{id:order.id,title:order.tokens+" tokens Gromma I.A.",quantity:1,currency_id:"BRL",unit_price:order.amountCents/100}],
  external_reference:order.id,
  payment_methods:{excluded_payment_types:[{id:"ticket"},{id:"atm"}]},
  auto_return:"approved",
  back_urls:{success:back,pending:back,failure:back},
  notification_url:config.origin+"/api/webhooks/gromma-token-payment?source_news=webhooks",
 })});
 const url=trustedCheckoutUrl(config.liveMode?preference.init_point:preference.sandbox_init_point);
 if(!url||typeof preference.id!=="string"||!preference.id)throw Error("Invalid checkout response");
 return {url,preferenceId:preference.id};
}
export function classifyPayment(payment:Record<string,unknown>,order:{id:string;amountCents:number;liveMode:boolean}){
 if(payment.external_reference!==order.id||payment.live_mode!==order.liveMode||payment.currency_id!=="BRL"||typeof payment.transaction_amount!=="number"||!Number.isFinite(payment.transaction_amount)||Math.abs(payment.transaction_amount*100-order.amountCents)>0.00001)return null;
 if(payment.status==="refunded"||payment.status==="charged_back"||(typeof payment.transaction_amount_refunded==="number"&&payment.transaction_amount_refunded>0))return "REVERSED" as const;
 return payment.status==="approved"?"PAID" as const:null;
}
export async function reconcileTokenPayment(config:Config,paymentId:string){
 if(!/^\d{1,30}$/.test(paymentId))return;
 const payment=await mpRequest("/v1/payments/"+paymentId,config) as Record<string,unknown>;
 if(String(payment.id)!==paymentId||typeof payment.external_reference!=="string")return;
 const linked=await prisma.grommaAiTokenOrder.findUnique({where:{id:payment.external_reference}});
 if(!linked||linked.liveMode!==config.liveMode)return;
 await prisma.$transaction(async tx=>{
  await lockTokenAccount(tx,linked.barberShopId);
  const order=await tx.grommaAiTokenOrder.findUniqueOrThrow({where:{id:linked.id}});
  const state=classifyPayment(payment,order);
  if(!state||order.status==="REVERSED"||(order.paymentId&&order.paymentId!==paymentId))return;
  if(order.status==="PAID"&&state==="PAID")return;
  // Unique paymentId + tenant lock prevent duplicate credit even on webhook retries.
  const duplicate=await tx.grommaAiTokenOrder.findUnique({where:{paymentId}});
  if(duplicate&&duplicate.id!==order.id)return;
  await tx.grommaAiTokenOrder.update({where:{id:order.id},data:{
   status:state,paymentId,...(state==="PAID"?{paidAt:new Date()}:{reversedAt:new Date()}),
  }});
  await tx.adminAuditLog.create({data:{barberShopId:order.barberShopId,adminEmail:"mercadopago-webhook",action:"GROMMA_AI_TOKEN_"+state,details:{orderId:order.id,tokens:order.tokens,amountCents:order.amountCents,paymentId}}});
 });
}
