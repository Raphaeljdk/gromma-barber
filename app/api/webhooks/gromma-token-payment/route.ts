import { tokenPaymentConfig, validPaymentSignature, reconcileTokenPayment } from "@/lib/gromma-ai/token-payments";
export const runtime="nodejs";
export async function POST(request:Request){
 const config=tokenPaymentConfig();
 if(!config)return new Response("Unavailable",{status:503});
 const url=new URL(request.url),id=url.searchParams.get("data.id")||"";
 if(!validPaymentSignature(config.secret,id,request.headers.get("x-request-id")||"",request.headers.get("x-signature")||""))return new Response("Unauthorized",{status:401});
 if(url.searchParams.get("type")!=="payment")return new Response("OK");
 try{
  await reconcileTokenPayment(config,id);
  return new Response("OK");
 }catch{
  // Retry via provider rather than acknowledging an unpersisted payment.
  return new Response("Retry",{status:503});
 }
}
