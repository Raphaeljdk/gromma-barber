"use server";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {createHash} from "node:crypto";
async function context(form:FormData){
 const tenant=String(form.get("tenantCode")??"").trim().toUpperCase();
 const path="/erp/"+encodeURIComponent(tenant)+"/financeiro-portal-contador";
 const actor=await requireTenantAccess(tenant);
 const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(actor.type==="TENANT"&&(actor.barberShopId!==shop.id||!["OWNER","ACCOUNTANT"].includes(actor.role))))redirect(path+"?erro=permissao");
 return {actor,shop,path,tenant};
}
const val=(form:FormData,key:string,max:number)=>String(form.get(key)??"").trim().slice(0,max);
export async function sendAccountantRequest(form:FormData){
 const {actor,shop,path,tenant}=await context(form);
 if(actor.type==="TENANT"&&actor.role!=="ACCOUNTANT")redirect(path+"?erro=permissao");
 const subject=val(form,"subject",120),message=val(form,"message",2000),deadline=val(form,"deadline",10);
 if(subject.length<3||message.length<5||(deadline&&(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||new Date(deadline).toISOString().slice(0,10)!==deadline)))redirect(path+"?portal=solicitacoes&erro=campos");
 await prisma.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"ACCOUNTANT_REQUESTED",details:{subject,message,deadline}}});
 revalidatePath("/erp/"+encodeURIComponent(tenant),"layout");
 redirect(path+"?portal=solicitacoes&ok=solicitacao");
}
export async function closeAccountantRequest(form:FormData){
 const {actor,shop,path,tenant}=await context(form);
 if(actor.type==="TENANT"&&actor.role!=="OWNER")redirect(path+"?erro=permissao");
 const requestId=val(form,"requestId",100),response=val(form,"response",2000);
 if(response.length<3)redirect(path+"?portal=solicitacoes&erro=campos");
 try{await prisma.$transaction(async tx=>{
 const request=await tx.adminAuditLog.findFirst({where:{id:requestId,barberShopId:shop.id,action:"ACCOUNTANT_REQUESTED"},select:{id:true}});
 if(!request)throw Error("Solicitação inexistente");
 const done=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"ACCOUNTANT_REQUEST_RESOLVED",details:{path:["requestId"],equals:requestId}},select:{id:true}});
 if(done)throw Error("Já respondida");
 await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"ACCOUNTANT_REQUEST_RESOLVED",details:{requestId,response}}});
 },{isolationLevel:"Serializable"});}catch{redirect(path+"?portal=solicitacoes&erro=solicitacao");}
 revalidatePath("/erp/"+encodeURIComponent(tenant),"layout");
 redirect(path+"?portal=solicitacoes&ok=resposta");
}
export async function sendAccountantDocument(form:FormData){
 const {actor,shop,path,tenant}=await context(form);
 const kind=val(form,"kind",20),title=val(form,"title",120),file=form.get("document");
 if(!["FATURA","RELATORIO"].includes(kind)||title.length<3||!(file instanceof File)||file.size<5||file.size>700000||!(/\.pdf$/i.test(file.name)))redirect(path+"?portal=documentos&erro=arquivo");
 const buffer=Buffer.from(await file.arrayBuffer());
 if(buffer.subarray(0,5).toString()!=="%PDF-")redirect(path+"?portal=documentos&erro=arquivo");
 const hash=createHash("sha256").update(buffer).digest("hex");
 try{await prisma.$transaction(async tx=>{
 const count=await tx.adminAuditLog.count({where:{barberShopId:shop.id,action:"ACCOUNTANT_DOCUMENT_SHARED"}});
 if(count>=100)throw Error("Limite");
 const existing=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"ACCOUNTANT_DOCUMENT_SHARED",details:{path:["hash"],equals:hash}},select:{id:true}});
 if(existing)throw Error("Duplicado");
 await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"ACCOUNTANT_DOCUMENT_SHARED",details:{kind,title,hash,pdfBase64:buffer.toString("base64")}}});
 },{isolationLevel:"Serializable"});}catch{redirect(path+"?portal=documentos&erro=arquivo");}
 revalidatePath("/erp/"+encodeURIComponent(tenant),"layout");
 redirect(path+"?portal=documentos&ok=documento");
}
