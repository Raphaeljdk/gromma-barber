import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { metaConfig, validMetaSignature, extractMessages, sendMetaText } from "@/lib/gromma-ai/meta";
import { processConversation } from "@/lib/gromma-ai/conversation";
import { readGrommaAiSettings } from "@/lib/gromma-ai/barbershop-settings";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(req:NextRequest){
  const config=metaConfig(), params=req.nextUrl.searchParams;
  if(config && params.get("hub.mode")==="subscribe" && params.get("hub.verify_token")===config.verify && params.has("hub.challenge"))
    return new Response(params.get("hub.challenge"),{status:200});
  return new Response("Forbidden",{status:403});
}
export async function POST(req:NextRequest){
  const config=metaConfig();
  if(!config) return new Response("Unavailable",{status:503});
  if(Number(req.headers.get("content-length"))>262144) return new Response("Too large",{status:413});
  const raw=await req.text();
  if(Buffer.byteLength(raw)>262144) return new Response("Too large",{status:413});
  if(!validMetaSignature(raw,req.headers.get("x-hub-signature-256"),config.secret)) return new Response("Forbidden",{status:403});
  let payload:unknown;try{payload=JSON.parse(raw);}catch{return new Response("Invalid JSON",{status:400});}
  const events=extractMessages(payload,config.wabaId,config.phoneId);
  if(!events.length) return NextResponse.json({ok:true});
  const shop=await prisma.barberShop.findFirst({where:{tenantCode:config.tenantCode,status:"APPROVED",accessReleased:true},select:{id:true,enabledFeatures:true}});
  if(!shop) return new Response("Unavailable",{status:503});
  const settings=readGrommaAiSettings(shop.enabledFeatures);
  for(const event of events){
    const externalId="meta:"+event.id;
    if(await prisma.grommaAiMessage.findUnique({where:{externalId},select:{id:true}})) continue;
    const key=shop.id+":"+config.phoneId+":"+event.phone;
    const conversation=await prisma.grommaAiConversation.upsert({where:{whatsappKey:key},create:{barberShopId:shop.id,whatsappKey:key,customerPhone:event.phone},update:{}});
    const claim=await prisma.grommaAiConversation.updateMany({where:{id:conversation.id,processing:false},data:{processing:true}});
    if(!claim.count) return new Response("Busy",{status:503});
    try{
      if(await prisma.grommaAiMessage.findUnique({where:{externalId},select:{id:true}})) continue;
      const current=await prisma.grommaAiConversation.findUniqueOrThrow({where:{id:conversation.id}});
      const normalized=event.phone.slice(2);
      const matches=await prisma.$queryRaw<Array<{id:string;name:string}>>`SELECT id,name FROM "Customer" WHERE "barberShopId"=${shop.id} AND active=true AND (regexp_replace(coalesce(phone,''),'[^0-9]','','g') IN (${normalized},${event.phone}) OR regexp_replace(coalesce(whatsapp,''),'[^0-9]','','g') IN (${normalized},${event.phone})) LIMIT 2`;
      const match=matches.length===1?matches[0]:undefined;
      const stale=event.timestamp.getTime()<Date.now()-86400000 || (current.lastInboundAt && event.timestamp<current.lastInboundAt);
      await prisma.grommaAiConversation.update({where:{id:current.id},data:{customerId:match?.id??null,lastInboundAt:stale?current.lastInboundAt:event.timestamp}});
      const forcedHandoff=event.unsupported || matches.length>1 || !settings.automations.answerQuestions || process.env.WHATSAPP_BOT_ENABLED!=="true";
      if(stale || current.status!=="BOT" || forcedHandoff){
        await prisma.$transaction([
          prisma.grommaAiMessage.create({data:{conversationId:current.id,role:"user",content:event.text,externalId}}),
          ...(forcedHandoff && current.status==="BOT" ? [prisma.grommaAiConversation.update({where:{id:current.id},data:{status:"HUMAN",pendingBooking:Prisma.DbNull}})] : [])
        ]);
        continue;
      }
      const answer=await processConversation({shopId:shop.id,tenantCode:config.tenantCode,conversation:current,message:event.text,identity:{phone:event.phone,name:match?.name},externalId,allowBooking:settings.automations.bookAppointments,handoffMessage:settings.humanHandoffMessage});
      await sendMetaText(config,event.phone,answer.reply);
    }catch{
      // Do not replay uncertain bookings/sends; surface for manual reconciliation.
      await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{status:"HUMAN",pendingBooking:Prisma.DbNull}});
      await prisma.grommaAiMessage.create({data:{conversationId:conversation.id,role:"system",content:"Falha no processamento/envio. Conferir agenda e WhatsApp antes de reenviar."}});
      return new Response("Retry",{status:503});
    }finally{
      await prisma.grommaAiConversation.update({where:{id:conversation.id},data:{processing:false}});
    }
  }
  return NextResponse.json({ok:true});
}
