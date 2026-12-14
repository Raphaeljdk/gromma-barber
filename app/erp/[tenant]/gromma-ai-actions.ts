"use server";

import { Prisma, Prisma as PrismaValue } from "@prisma/client";
import { readUsageConfig } from "@/lib/gromma-ai/usage-config";
import { PRICE_ID, purchaseQuote } from "@/lib/gromma-ai/token-credits";
import { tokenPaymentConfig, canCheckout, createTokenCheckout, trustedCheckoutUrl, tokenPaymentMethod, reconcileTokenPayment } from "@/lib/gromma-ai/token-payments";
import { readAutomationConfig, automationKinds } from "@/lib/gromma-ai/automation-config";
import { brazilPhone } from "@/lib/gromma-ai/policy";
import { findVerifiedCustomer, metaConnections, claimDelivery, finishDelivery, sendMeta } from "@/lib/gromma-ai/meta";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { GROMMA_AI_AUTOMATIONS, validateGrommaAiSettings } from "@/lib/gromma-ai/barbershop-settings";
import { validateGrommaWhatsappOnboarding } from "@/lib/gromma-ai/whatsapp-onboarding";

export async function saveGrommaAiSettings(formData: FormData) {
  const tenantCode = String(formData.get("tenantCode") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) redirect("/cliente/login");
  const path = "/erp/" + encodeURIComponent(tenantCode) + "/gromma-ia";
  const viewer = await requireTenantAccess(tenantCode);
  if (viewer.type === "TENANT" && !["OWNER", "MANAGER"].includes(viewer.role)) {
    redirect(path + "?erro=gromma-ia-config");
  }
  const shop = await prisma.barberShop.findUnique({
    where: { tenantCode },
    select: { id: true, status: true, accessReleased: true },
  });
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased ||
    (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) redirect("/cliente/login");

  let settings;
  try {
    settings = validateGrommaAiSettings({
      assistantName: formData.get("assistantName"),
      tone: formData.get("tone"),
      welcomeMessage: formData.get("welcomeMessage"),
      businessDescription: formData.get("businessDescription"),
      promotions: formData.get("promotions"),
      customInstructions: formData.get("customInstructions"),
      humanHandoffMessage: formData.get("humanHandoffMessage"),
      maximumLateMinutes: formData.get("maximumLateMinutes"),
      lateNoticeTo: formData.get("lateNoticeTo"),
      automations: Object.fromEntries(GROMMA_AI_AUTOMATIONS.map(({ key }) => [key, formData.get("automation_" + key) === "on"])),
    });
  } catch {
    redirect(path + "?erro=gromma-ia-config");
  }

  try {
    await prisma.$transaction(async tx => {
      const current = await tx.barberShop.findUniqueOrThrow({
        where: { id: shop.id }, select: { enabledFeatures: true },
      });
      const previous = current.enabledFeatures;
      const root = previous && typeof previous === "object" && !Array.isArray(previous)
        ? previous : {};
      await tx.barberShop.update({
        where: { id: shop.id },
        data: { enabledFeatures: {
          ...root,
          grommaAiSettings: { ...settings, updatedAt: new Date().toISOString() },
        } as Prisma.InputJsonValue },
      });
      await tx.adminAuditLog.create({
        data: {
          barberShopId: shop.id,
          adminEmail: viewer.email,
          action: "GROMMA_AI_SETTINGS_UPDATED",
          details: { tenantCode, changed: ["assistant", "business", "automations"], automaticSendsEnabled: false },
        },
      });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    console.error("Unable to save Gromma AI settings", error);
    redirect(path + "?erro=gromma-ia-config");
  }
  revalidatePath(path);
  redirect(path + "?ok=gromma-ia-config");
}

/**
 * Salva apenas os dados não sensíveis de preparação do número.
 * A autorização oficial por Embedded Signup será feita posteriormente no backend Meta.
 */
export async function saveGrommaWhatsappOnboarding(formData: FormData) {
  const tenantCode = String(formData.get("tenantCode") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) redirect("/cliente/login");
  const path = "/erp/" + encodeURIComponent(tenantCode) + "/gromma-ia";
  const viewer = await requireTenantAccess(tenantCode);
  if (viewer.type === "TENANT" && !["OWNER", "MANAGER"].includes(viewer.role)) {
    redirect(path + "?erro=whatsapp-number");
  }
  const shop = await prisma.barberShop.findUnique({
    where: { tenantCode }, select: { id: true, status: true, accessReleased: true },
  });
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased ||
    (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) redirect("/cliente/login");

  let setup;
  try {
    setup = validateGrommaWhatsappOnboarding({
      phoneNumber: formData.get("phoneNumber"),
      mode: formData.get("mode"),
    });
  } catch {
    redirect(path + "?erro=whatsapp-number");
  }
  try {
    await prisma.$transaction(async tx => {
      const current = await tx.barberShop.findUniqueOrThrow({
        where: { id: shop.id }, select: { enabledFeatures: true },
      });
      const root = current.enabledFeatures && typeof current.enabledFeatures === "object" &&
        !Array.isArray(current.enabledFeatures) ? current.enabledFeatures : {};
      await tx.barberShop.update({
        where: { id: shop.id },
        data: { enabledFeatures: {
          ...root,
          grommaWhatsappOnboarding: { ...setup, updatedAt: new Date().toISOString() },
        } as Prisma.InputJsonValue },
      });
      await tx.adminAuditLog.create({
        data: {
          barberShopId: shop.id,
          adminEmail: viewer.email,
          action: "GROMMA_AI_WHATSAPP_ONBOARDING_PREPARED",
          details: { mode: setup.mode, connected: false, automaticSendsEnabled: false },
        },
      });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    console.error("Unable to prepare Gromma WhatsApp onboarding", error);
    redirect(path + "?erro=whatsapp-number");
  }
  revalidatePath(path);
  redirect(path + "?ok=whatsapp-number");
}

async function automationAccess(form:FormData,manager=true){
 const tenantCode=String(form.get("tenantCode")||"").trim().toUpperCase();
 const path="/erp/"+encodeURIComponent(tenantCode)+"/gromma-ia";
 const viewer=await requireTenantAccess(tenantCode);
 const shop=await prisma.barberShop.findFirst({where:{tenantCode,status:"APPROVED",accessReleased:true}});
 const roles=manager?["OWNER","MANAGER"]:["OWNER","MANAGER","RECEPTIONIST"];
 if(!shop||(viewer.type==="TENANT"&&(viewer.barberShopId!==shop.id||!roles.includes(viewer.role))))redirect("/cliente/login");
 return {shop,viewer,path};
}
export async function saveGrommaAutomationConfig(form:FormData){
 const {shop,viewer,path}=await automationAccess(form);
 try{
  const days=String(form.get("followupDays")||"").split(",").map(s=>Number(s.trim()));
  if(!days.length||days.length>6||days.some(d=>!Number.isSafeInteger(d)||d<1||d>365))throw Error("Invalid days");
  const templates=Object.fromEntries(automationKinds.map(kind=>{
    const name=String(form.get("template_"+kind)||"").trim();
    if(name&&!/^[a-z0-9_]{1,100}$/.test(name))throw Error("Invalid template");
    return [kind,name];
  }));
  const sendStartHour=Number(form.get("sendStartHour")),sendEndHour=Number(form.get("sendEndHour"));
  if(!Number.isInteger(sendStartHour)||!Number.isInteger(sendEndHour)||sendStartHour<0||sendEndHour>24||sendStartHour>=sendEndHour)throw Error("Invalid send window");
  const birthdayMessage=String(form.get("birthdayMessage")||"").trim();
  if(birthdayMessage.length>250)throw Error("Invalid message");
  const productId=String(form.get("productId")||""), productDays=Number(form.get("productDays")||0);
  if(!Number.isSafeInteger(productDays)||productDays<0||productDays>3650)throw Error("Invalid product days");
  await prisma.$transaction(async tx=>{
   const current=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id}});
   const root=current.enabledFeatures&&typeof current.enabledFeatures==="object"&&!Array.isArray(current.enabledFeatures)?current.enabledFeatures:{};
   const cfg=readAutomationConfig(root);
   if(productId){
    const product=await tx.product.findFirst({where:{id:productId,barberShopId:shop.id,active:true}});
    if(!product)throw Error("Invalid product");
    if(productDays)cfg.productRepurchaseDays[productId]=productDays;else delete cfg.productRepurchaseDays[productId];
   }
   await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:{...root,grommaAiAutomationConfig:{...cfg,templates,birthdayMessage,sendStartHour,sendEndHour,followupDays:[...new Set(days)]}} as Prisma.InputJsonValue}});
   await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"GROMMA_AI_AUTOMATION_CONFIG"}});
  },{isolationLevel:"Serializable"});
 }catch{redirect(path+"?erro=gromma-automation");}
 revalidatePath(path);redirect(path+"?ok=gromma-automation");
}
export async function saveGrommaConsent(form:FormData){
 const {shop,viewer,path}=await automationAccess(form);
 const phone=brazilPhone(String(form.get("phone")||"")),evidence=String(form.get("evidence")||"").trim();
 if(!phone||evidence.length<10||evidence.length>300)redirect(path+"?erro=gromma-consent");
 const verified=await findVerifiedCustomer(shop.id,phone);
 if(!verified.customer)redirect(path+"?erro=gromma-consent");
 const data={utilityConsent:form.get("utility")==="on",marketingConsent:form.get("marketing")==="on",consentEvidence:evidence};
 await prisma.$transaction([
  prisma.grommaAiContact.upsert({where:{barberShopId_phone:{barberShopId:shop.id,phone}},create:{barberShopId:shop.id,phone,...data},update:data}),
  prisma.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"GROMMA_AI_CONSENT_UPDATED",details:{customerId:verified.customer.id,utility:data.utilityConsent,marketing:data.marketingConsent}}})
 ]);
 revalidatePath(path);redirect(path+"?ok=gromma-consent");
}
export async function resumeGrommaConversation(form:FormData){
 const {shop,viewer,path}=await automationAccess(form,false);
 const id=String(form.get("conversationId")||"");
 await prisma.$transaction([
  prisma.grommaAiConversation.updateMany({where:{id,barberShopId:shop.id,status:"HUMAN",OR:[{processingUntil:null},{processingUntil:{lt:new Date()}}]},data:{status:"BOT",pendingBooking:PrismaValue.DbNull,pendingOperation:PrismaValue.DbNull}}),
  prisma.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"GROMMA_AI_HANDOFF_RESUMED",details:{conversationId:id}}})
 ]);
 revalidatePath(path);redirect(path+"?ok=gromma-handoff");
}


export async function sendGrommaHumanReply(form:FormData){
 const {shop,path}=await automationAccess(form,false);
 const id=String(form.get("conversationId")||""),message=String(form.get("message")||"").trim();
 const key=String(form.get("messageKey")||"");
 if(!message||message.length>1200||!/^human:[a-f0-9-]{36}$/.test(key))redirect(path+"?erro=gromma-handoff");
 const c=await prisma.grommaAiConversation.findFirst({where:{id,barberShopId:shop.id,status:"HUMAN",lastInboundAt:{gt:new Date(Date.now()-23*3600000)}}});
 const conn=metaConnections().find(c=>c.shopId===shop.id);
 if(!c?.whatsappKey||!c.customerPhone||!conn)redirect(path+"?erro=gromma-handoff");
 const claim=await claimDelivery(shop.id,key,"HUMAN_REPLY");
 if(!claim)redirect(path+"?ok=gromma-handoff");
 try{
  const providerId=await sendMeta(conn,c.customerPhone,{type:"text",text:{body:message}});
  await finishDelivery(claim.id,"ACCEPTED",providerId);
  await prisma.grommaAiMessage.create({data:{conversationId:c.id,role:"assistant",content:message}});
 }catch{await finishDelivery(claim.id,"FAILED");redirect(path+"?erro=gromma-handoff");}
 revalidatePath(path);redirect(path+"?ok=gromma-handoff");
}

export async function saveGrommaUsageConfig(form:FormData){
 const {shop,viewer,path}=await automationAccess(form);
 if(viewer.type!=="ADMIN")redirect(path+"?erro=gromma-usage");
 const keys=["monthlyTokens","monthlyRequests","monthlyBudgetCents","inputRateCents","outputRateCents"] as const;
 const raw=Object.fromEntries(keys.map(k=>[k,Number(form.get(k))]));
 const config=readUsageConfig({grommaAiUsageConfig:raw});
 if(keys.some(k=>config[k]!==raw[k])||(config.monthlyBudgetCents>0&&(!config.inputRateCents||!config.outputRateCents)))redirect(path+"?erro=gromma-usage");
 await prisma.$transaction(async tx=>{
  const current=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id}});
  const root=current.enabledFeatures&&typeof current.enabledFeatures==="object"&&!Array.isArray(current.enabledFeatures)?current.enabledFeatures:{};
  await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:{...root,grommaAiUsageConfig:config} as Prisma.InputJsonValue}});
  await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"GROMMA_AI_USAGE_CONFIG"}});
 },{isolationLevel:"Serializable"});
 revalidatePath(path);redirect(path+"?ok=gromma-usage");
}
export async function takeGrommaConversation(form:FormData){
 const {shop,viewer,path}=await automationAccess(form,false);
 const id=String(form.get("conversationId")||"");
 const changed=await prisma.grommaAiConversation.updateMany({where:{id,barberShopId:shop.id,status:"BOT",whatsappKey:{not:null},OR:[{processingUntil:null},{processingUntil:{lt:new Date()}}]},data:{status:"HUMAN",pendingBooking:PrismaValue.DbNull,pendingOperation:PrismaValue.DbNull}});
 if(!changed.count)redirect(path+"?erro=gromma-handoff");
 await prisma.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"GROMMA_AI_HANDOFF_TAKEN",details:{conversationId:id}}});
 revalidatePath(path);redirect(path+"?ok=gromma-handoff");
}

export async function buyGrommaTokens(form:FormData){
 const {shop,viewer,path}=await automationAccess(form);
 if(viewer.type==="TENANT"&&viewer.role!=="OWNER")redirect(path+"?erro=token-purchase");
 const config=tokenPaymentConfig(),id=String(form.get("requestId")||""),paymentMethod=tokenPaymentMethod(form.get("paymentMethod"));
 if(!config||!paymentMethod||!canCheckout(config,shop.isDemo)||!/^[-a-f0-9]{36}$/.test(id))redirect(path+"?erro=token-purchase");
 let checkout:string|null=null;
 try{
  const existing=await prisma.grommaAiTokenOrder.findUnique({where:{id}});
  if(existing){
   if(existing.barberShopId===shop.id&&existing.liveMode===config.liveMode&&existing.status==="PENDING"&&existing.paymentMethod===paymentMethod)checkout=trustedCheckoutUrl(existing.checkoutUrl);
  }else{
   const price=await prisma.grommaAiTokenPrice.findUnique({where:{id:PRICE_ID}});
   const quote=purchaseQuote(Number(form.get("packs")),price?.centsPerPack||0);
   if(!quote||Number(form.get("quotedCents"))!==price?.centsPerPack)throw Error("Price changed");
   const order=await prisma.grommaAiTokenOrder.create({data:{id,barberShopId:shop.id,...quote,paymentMethod,liveMode:config.liveMode,requestedBy:viewer.email}});
   try{
    const result=await createTokenCheckout(config,order,{name:shop.legalName||shop.tradeName,document:shop.document,email:shop.email});
    await prisma.grommaAiTokenOrder.update({where:{id},data:{providerChargeId:result.chargeId,checkoutUrl:result.url}});
    checkout=result.url;
   }catch{
    // A charge without a stored checkout link is never exposed to the buyer.
    await prisma.grommaAiTokenOrder.updateMany({where:{id,status:"PENDING"},data:{status:"FAILED"}});
   }
  }
 }catch{
  // Never show provider internals or secrets.
 }
 revalidatePath(path);
 if(!checkout)redirect(path+"?erro=token-purchase");
 redirect(checkout);
}

export async function refreshGrommaTokenPayment(form:FormData){
 const {shop,viewer,path}=await automationAccess(form);
 if(viewer.type==="TENANT"&&viewer.role!=="OWNER")redirect(path+"?erro=token-purchase");
 const config=tokenPaymentConfig(),id=String(form.get("orderId")||"");
 if(!config||!canCheckout(config,shop.isDemo)||!/^[-a-f0-9]{36}$/.test(id))redirect(path+"?erro=token-purchase");
 const order=await prisma.grommaAiTokenOrder.findFirst({where:{id,barberShopId:shop.id,liveMode:config.liveMode}});
 if(!order)redirect(path+"?erro=token-purchase");
 try{await reconcileTokenPayment(config,id,true);}catch{redirect(path+"?erro=token-purchase");}
 revalidatePath(path);redirect(path+"?ok=token-checkout");
}
