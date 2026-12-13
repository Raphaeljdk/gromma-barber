import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { metaConfig, sendMetaText } from "@/lib/gromma-ai/meta";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
export const dynamic = "force-dynamic";
export async function GET(_req: NextRequest, context: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await context.params;
  const tenantCode = decodeURIComponent(tenant).trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) return NextResponse.json({ error: "tenant inválido" }, { status: 400 });
  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findFirst({ where: { tenantCode, status: "APPROVED", accessReleased: true }, select: { id: true } });
  if (!shop || (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) return NextResponse.json({ error: "acesso negado" }, { status: 403 });
  if (viewer.type === "TENANT" && !["OWNER","MANAGER","RECEPTIONIST"].includes(viewer.role)) return NextResponse.json({ error: "permissão negada" }, { status: 403 });
  const conversations = await prisma.grommaAiConversation.findMany({ where: { barberShopId: shop.id }, orderBy: { updatedAt: "desc" }, take: 25,
    select: { id: true, status: true, createdAt: true, customerPhone:true, whatsappKey:true, processing:true, messages: { orderBy: { createdAt: "desc" }, take: 30, select: { id: true, role: true, content: true, createdAt: true } } } });
  return NextResponse.json({ conversations: conversations.map(({whatsappKey,...c})=>({...c,channel:whatsappKey?"WHATSAPP":"SIMULATOR",messages:c.messages.reverse()})) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req:NextRequest,context:{params:Promise<{tenant:string}>}){
  const tenantCode=decodeURIComponent((await context.params).tenant).trim().toUpperCase();
  if(!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) return NextResponse.json({error:"tenant inválido"},{status:400});
  const viewer=await requireTenantAccess(tenantCode);
  const shop=await prisma.barberShop.findFirst({where:{tenantCode,status:"APPROVED",accessReleased:true},select:{id:true}});
  if(!shop || (viewer.type==="TENANT" && (viewer.barberShopId!==shop.id || !["OWNER","MANAGER","RECEPTIONIST"].includes(viewer.role)))) return NextResponse.json({error:"acesso negado"},{status:403});
  const body=await req.json().catch(()=>null);
  if(!body || typeof body.id!=="string" || !["take","resume","send"].includes(body.action)) return NextResponse.json({error:"ação inválida"},{status:400});
  const claim=await prisma.grommaAiConversation.updateMany({where:{id:body.id,barberShopId:shop.id,processing:false},data:{processing:true}});
  if(!claim.count) return NextResponse.json({error:"Conversa indisponível ou ocupada."},{status:409});
  try{
    const c=await prisma.grommaAiConversation.findUniqueOrThrow({where:{id:body.id}});
    if(body.action==="take" || body.action==="resume"){
      await prisma.grommaAiConversation.update({where:{id:c.id},data:{status:body.action==="take"?"HUMAN":"BOT",pendingBooking:Prisma.DbNull}});
    } else {
      const text=typeof body.message==="string"?body.message.trim():"";
      const config=metaConfig();
      if(c.status!=="HUMAN" || !c.whatsappKey || !c.customerPhone || !config || config.tenantCode!==tenantCode || !c.whatsappKey.startsWith(shop.id+":"+config.phoneId+":") || !c.lastInboundAt || c.lastInboundAt.getTime()<Date.now()-86400000 || !text || text.length>1200)
        return NextResponse.json({error:"Envio exige atendimento humano, conexão oficial e janela de 24 horas."},{status:400});
      await sendMetaText(config,c.customerPhone,text);
      await prisma.grommaAiMessage.create({data:{conversationId:c.id,role:"human",content:text}});
      await prisma.grommaAiConversation.update({where:{id:c.id},data:{updatedAt:new Date()}});
    }
    return NextResponse.json({ok:true});
  }catch{return NextResponse.json({error:"Falha na operação. Confira o WhatsApp antes de reenviar."},{status:502});}
  finally{await prisma.grommaAiConversation.update({where:{id:body.id},data:{processing:false}});}
}
