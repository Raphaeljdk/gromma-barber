import { prisma } from "@/lib/prisma";
import { safeEqual, validMetaSignature, brazilPhone } from "@/lib/gromma-ai/policy";
import { resolvedMetaConnections, claimDelivery, finishDelivery, sendMeta } from "@/lib/gromma-ai/meta";
import { whatsappReply } from "@/lib/gromma-ai/whatsapp-chat";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;

export async function GET(request:Request){
  const query=new URL(request.url).searchParams,token=process.env.META_VERIFY_TOKEN||"";
  if(token.length<24||query.get("hub.mode")!=="subscribe"||!safeEqual(query.get("hub.verify_token")||"",token))return new Response("Forbidden",{status:403});
  return new Response(query.get("hub.challenge")||"",{headers:{"Content-Type":"text/plain"}});
}
export async function POST(request:Request){
  if(Number(request.headers.get("content-length"))>500000)return new Response("Too large",{status:413});
  const body=await request.text();
  if(body.length>500000||!validMetaSignature(body,request.headers.get("x-hub-signature-256")||"",process.env.META_APP_SECRET||""))return new Response("Forbidden",{status:403});
  let payload;
  try{payload=JSON.parse(body);}catch{return new Response("Bad request",{status:400});}
  if(payload.object!=="whatsapp_business_account")return new Response("OK");
  const connections=await resolvedMetaConnections();
  for(const entry of Array.isArray(payload.entry)?payload.entry:[]){
    for(const change of Array.isArray(entry.changes)?entry.changes:[]){
      if(change.field!=="messages")continue;
      const value=change.value;
      const conn=connections.find(c=>c.wabaId===entry.id&&c.phoneNumberId===value?.metadata?.phone_number_id);
      if(!conn)continue;
      const shop=await prisma.barberShop.findFirst({where:{id:conn.shopId,status:"APPROVED",accessReleased:true,isDemo:false},select:{id:true}});
      if(!shop)continue;
      for(const status of Array.isArray(value.statuses)?value.statuses:[]){
        if(typeof status.id!=="string"||!["sent","delivered","read","failed"].includes(status.status))continue;
        const next=String(status.status).toUpperCase();
        const allowed=next==="SENT"?["ACCEPTED"]:next==="DELIVERED"?["ACCEPTED","SENT"]:next==="READ"?["ACCEPTED","SENT","DELIVERED"]:["ACCEPTED","SENT"];
        await prisma.grommaAiDelivery.updateMany({where:{barberShopId:shop.id,providerId:status.id,status:{in:allowed}},data:{status:next}});
      }
      for(const msg of Array.isArray(value.messages)?value.messages:[]){
        if(typeof msg.id!=="string"||!msg.id||msg.id.length>250||typeof msg.from!=="string")continue;
        const phone=brazilPhone(msg.from),unsupported=msg.type!=="text"||typeof msg.text?.body!=="string"||msg.text.body.length>1200;
        const message=unsupported?"[Mensagem não textual ou extensa]":msg.text.body.trim();
        if(!phone||!message||!Number.isFinite(Number(msg.timestamp))||Date.now()-Number(msg.timestamp)*1000>23*3600000||Number(msg.timestamp)*1000>Date.now()+300000)continue;
        const key="in:"+msg.id;
        const already=await prisma.grommaAiDelivery.findUnique({where:{barberShopId_key:{barberShopId:shop.id,key}}});
        if(already)continue;
        const whatsappKey=shop.id+":"+phone;
        const conversation=await prisma.grommaAiConversation.upsert({where:{whatsappKey},create:{barberShopId:shop.id,whatsappKey,customerPhone:phone},update:{}});
        const lease=new Date(Date.now()+90000);
        const acquired=await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,OR:[{processingUntil:null},{processingUntil:{lt:new Date()}}]},data:{processingUntil:lease}});
        if(!acquired.count)return new Response("Retry",{status:503});
        try{
          const claim=await claimDelivery(shop.id,key,"INBOUND");
          if(!claim)continue;
          try{
            const name=String(value.contacts?.find((c:{wa_id:string})=>c.wa_id===msg.from)?.profile?.name||"").slice(0,120);
            const incomingAt=new Date(Number(msg.timestamp)*1000);
            await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,OR:[{lastInboundAt:null},{lastInboundAt:{lt:incomingAt}}]},data:{lastInboundAt:incomingAt}});
            const fresh=await prisma.grommaAiConversation.findUniqueOrThrow({where:{id:conversation.id}});
            const outOfOrder=conversation.lastInboundAt&&incomingAt<conversation.lastInboundAt;
            if(unsupported||outOfOrder)await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{status:"HUMAN"}});
            const reply=unsupported||outOfOrder?null:await whatsappReply(shop.id,fresh,phone,name,message);
            await prisma.grommaAiMessage.create({data:{conversationId:conversation.id,role:"user",content:message}});
            if(reply){
              await prisma.grommaAiMessage.create({data:{conversationId:conversation.id,role:"assistant",content:reply}});
              const providerId=await sendMeta(conn,phone,{type:"text",text:{body:reply.slice(0,4000)}});
              await finishDelivery(claim.id,"ACCEPTED",providerId);
            }else await finishDelivery(claim.id,"RECORDED");
          }catch{await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{status:"HUMAN"}});await prisma.grommaAiMessage.create({data:{conversationId:conversation.id,role:"system",content:"Falha de atendimento ou entrega. Confira agenda e WhatsApp antes de reenviar."}});await finishDelivery(claim.id,"FAILED");}
        }finally{
          await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,processingUntil:lease},data:{processingUntil:null}});
        }
      }
    }
  }
  return new Response("OK");
}
