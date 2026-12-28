"use server";
import {prisma} from "@/lib/prisma";
import {readWorkspace} from "@/lib/erp-workspace";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {hasStaffPermission} from "@/lib/role-permissions";
import {validatePrivateToken} from "@/lib/loyalty";
import {subscriptionAccount} from "@/lib/club-invoices";
import {clubIntegrationUnit} from "@/lib/club-integration-config";
import {createSubscriptionCheckout,integrationReference} from "@/lib/club-integration-bridge";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {createHash} from "node:crypto";
const val=(f:FormData,k:string,max=100)=>String(f.get(k)??"").trim().slice(0,max);
export async function reportClubPayment(form:FormData){
 const tenant=val(form,"tenantCode",80).toUpperCase(),token=val(form,"accessToken",80),entryId=val(form,"entryId",100);
 const path="/meu-clube/"+encodeURIComponent(tenant)+"/"+encodeURIComponent(token);
 if(!/^[A-Z0-9-]{4,80}$/.test(tenant)||!/^[A-Za-z0-9_-]{42,44}$/.test(token))redirect("/cliente/login");
 try{await prisma.$transaction(async tx=>{
  const shop=await tx.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased)throw Error("Indisponível");
  const ws=readWorkspace(shop.enabledFeatures),access=validatePrivateToken(ws,token);
  if(!access||!ws.clubCharges.some(c=>c.entryId===entryId&&c.customerId===access.customerId))throw Error("Não autorizado");
  const customer=await tx.customer.findFirst({where:{id:access.customerId,barberShopId:shop.id,active:true},select:{id:true,name:true}});
  const entry=await tx.financialEntry.findFirst({where:{id:entryId,barberShopId:shop.id,type:"RECEIVABLE",status:"PENDING"}});
  if(!customer||!entry||clubIntegrationUnit(tenant,entry.unitId,"payments")||!subscriptionAccount(ws,entry))throw Error("Pagamento indisponível");
  const checkout=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CLUB_CHECKOUT_STARTED",details:{path:["entryId"],equals:entryId}},select:{id:true}});
  if(checkout)throw Error("Checkout existente");
  const exists=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CLUB_CUSTOMER_PAYMENT_REPORTED",details:{path:["entryId"],equals:entryId}},select:{id:true}});
  if(!exists)await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:"PORTAL_CLIENTE",action:"CLUB_CUSTOMER_PAYMENT_REPORTED",details:{entryId,customerId:customer.id,customerName:customer.name,amount:String(entry.amount)}}});
 },{isolationLevel:"Serializable"});}catch{redirect(path+"?faturaErro=1#faturas");}
 revalidatePath("/erp/"+encodeURIComponent(tenant),"layout");
 redirect(path+"?faturaOk=1#faturas");
}
export async function attachSubscriptionNfse(form:FormData){
 const tenant=val(form,"tenantCode",80).toUpperCase(),actor=await requireTenantAccess(tenant),path="/erp/"+encodeURIComponent(tenant)+"/financeiro-gromma-nf";
 const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(actor.type==="TENANT"&&(actor.barberShopId!==shop.id||!["OWNER","ACCOUNTANT"].includes(actor.role)||!hasStaffPermission(actor.role,readWorkspace(shop.enabledFeatures).rolePermissions,"VIEW_FINANCE"))))redirect(path+"?nfseErro=permissao");
 const entryId=val(form,"entryId"),number=val(form,"number",40),verificationKey=val(form,"verificationKey",50),file=form.get("nfsePdf");
 if(!/^[A-Za-z0-9./-]{1,40}$/.test(number)||(verificationKey&&!/^\d{50}$/.test(verificationKey))||form.get("verified")!=="on"||!(file instanceof File)||file.size<5||file.size>600000||!/\.pdf$/i.test(file.name))redirect(path+"?nfseErro=arquivo");
 const bytes=Buffer.from(await file.arrayBuffer());if(bytes.subarray(0,5).toString()!=="%PDF-")redirect(path+"?nfseErro=arquivo");
 const hash=createHash("sha256").update(bytes).digest("hex");
 try{await prisma.$transaction(async tx=>{
  const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id},select:{enabledFeatures:true}});
  const ws=readWorkspace(fresh.enabledFeatures),charge=ws.clubCharges.find(c=>c.entryId===entryId);
  const entry=await tx.financialEntry.findFirst({where:{barberShopId:shop.id,id:entryId,type:"RECEIVABLE",status:{in:["PAID","PENDING"]}}});
  if(!charge||!entry)throw Error("Fatura inexistente");
  if(actor.type==="TENANT"&&actor.role==="ACCOUNTANT"){
   const current=await tx.shopUser.findFirst({where:{id:actor.userId,barberShopId:shop.id,active:true,role:"ACCOUNTANT"},select:{unitId:true}});
   if(!current||(current.unitId&&current.unitId!==entry.unitId))throw Error("Filial não autorizada");
  }
  const reserved=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CLUB_NFSE_AUTO_REQUESTED",details:{path:["entryId"],equals:entryId}},select:{id:true}});
  if(reserved)throw Error("Emissão automática iniciada");
  const existing=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CLUB_NFSE_ATTACHED",OR:[{details:{path:["entryId"],equals:entryId}},{details:{path:["hash"],equals:hash}},...(verificationKey?[{details:{path:["verificationKey"],equals:verificationKey}}]:[])]},select:{id:true}});
  if(existing)throw Error("Documento duplicado");
  const payload=await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"CLUB_NFSE_PDF",details:{entryId,customerId:charge.customerId,pdfBase64:bytes.toString("base64")}},select:{id:true}});
  await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"CLUB_NFSE_ATTACHED",details:{entryId,customerId:charge.customerId,number,verificationKey,hash,payloadId:payload.id}}});
 },{isolationLevel:"Serializable"});}catch{redirect(path+"?nfseErro=registro");}
 revalidatePath("/erp/"+encodeURIComponent(tenant),"layout");
 redirect(path+"?nfseOk=1#assinaturas-fiscais");
}

export async function openSubscriptionCheckout(form:FormData){
 const tenant=val(form,"tenantCode",80).toUpperCase(),token=val(form,"accessToken",80),entryId=val(form,"entryId",100);
 const path="/meu-clube/"+encodeURIComponent(tenant)+"/"+encodeURIComponent(token);
 if(!/^[A-Z0-9-]{4,80}$/.test(tenant)||!/^[A-Za-z0-9_-]{42,44}$/.test(token))redirect("/cliente/login");
 let destination:string;
 try{
  const data=await prisma.$transaction(async tx=>{
   const shop=await tx.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
   if(!shop||shop.status!=="APPROVED"||!shop.accessReleased)throw Error("Indisponível");
   const ws=readWorkspace(shop.enabledFeatures),access=validatePrivateToken(ws,token);
   if(!access||!ws.clubCharges.some(c=>c.entryId===entryId&&c.customerId===access.customerId))throw Error("Não autorizado");
   const entry=await tx.financialEntry.findFirst({where:{id:entryId,barberShopId:shop.id,type:"RECEIVABLE",status:"PENDING"}});
   const customer=await tx.customer.findFirst({where:{id:access.customerId,barberShopId:shop.id,active:true},select:{name:true,cpf:true,email:true}});
   if(!entry?.unitId||!customer)throw Error("Fatura indisponível");
   const configured=clubIntegrationUnit(tenant,entry.unitId,"payments");
   if(!configured||ws.unitPolicies[entry.unitId]?.legalDocument.replace(/\D/g,"")!==configured.unit.merchantCnpj||!await tx.barberShopUnit.findFirst({where:{id:entry.unitId,barberShopId:shop.id,active:true},select:{id:true}}))throw Error("Integração indisponível");
   const c={tenant,unitId:entry.unitId,entryId,merchantCnpj:configured.unit.merchantCnpj,amountCents:Math.round(Number(entry.amount)*100)};
   if(c.amountCents<=0)throw Error("Valor inválido");
   const existing=await tx.adminAuditLog.findMany({where:{barberShopId:shop.id,action:{in:["CLUB_CHECKOUT_STARTED","CLUB_CUSTOMER_PAYMENT_REPORTED"]},details:{path:["entryId"],equals:entryId}},select:{action:true}});
   if(existing.some(x=>x.action==="CLUB_CUSTOMER_PAYMENT_REPORTED"))throw Error("Pagamento em conferência");
   if(!existing.some(x=>x.action==="CLUB_CHECKOUT_STARTED"))await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:"PORTAL_CLIENTE",action:"CLUB_CHECKOUT_STARTED",details:{entryId,reference:integrationReference(c,"payment"),amountCents:c.amountCents}}});
   return {c,customer};
  },{isolationLevel:"Serializable"});
  destination=(await createSubscriptionCheckout(data.c,data.customer)).url;
 }catch{redirect(path+"?faturaErro=1#faturas");}
 redirect(destination);
}
