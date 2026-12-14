import { prisma } from "@/lib/prisma";
import { tokenPaymentConfig, validPaymentWebhook, webhookReference, reconcileTokenPayment } from "@/lib/gromma-ai/token-payments";
export const runtime="nodejs";
export async function POST(request:Request){
 const config=tokenPaymentConfig();
 if(!config)return new Response("Unavailable",{status:503});
 let body:Record<string,unknown>;
 try{
  const text=await request.text();
  if(text.length>200000)return new Response("Payload too large",{status:413});
  const value:unknown=JSON.parse(text);
  if(!value||typeof value!=="object"||Array.isArray(value))return new Response("Bad request",{status:400});
  body=value as Record<string,unknown>;
 }catch{return new Response("Bad request",{status:400});}
 if(!validPaymentWebhook(config.confirmHash,body.confirmHash,request.headers.get("x-forwarded-for")||"",config.liveMode))return new Response("Unauthorized",{status:401});
 const ref=webhookReference(body);
 if(!ref)return new Response("OK");
 try{
  const id=ref.orderId||(ref.paymentId?(await prisma.grommaAiTokenOrder.findUnique({where:{paymentId:(config.liveMode?"live:":"test:")+ref.paymentId},select:{id:true}}))?.id:null);
  if(id)await reconcileTokenPayment(config,id);
  return new Response("OK");
 }catch{
  return new Response("Retry",{status:503});
 }
}
