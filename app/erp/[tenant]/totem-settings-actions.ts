"use server";
import {randomBytes} from "node:crypto";
import {Prisma} from "@prisma/client";
import {put} from "@vercel/blob";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {readTotems,totemRoot,clean,color,backgroundMode,gradientAngle,totemPath} from "@/lib/totem-config";
export async function saveTotem(form:FormData){
 const tenant=clean(form.get("tenantCode"),80).toUpperCase(),unit=clean(form.get("unitId"),80),mode=clean(form.get("mode"),20),path="/erp/"+encodeURIComponent(tenant)+"/totem-personalizacao";
 const viewer=await requireTenantAccess(tenant);
 let error="",publicPath="";
 try{
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true,activePlan:true,requestedPlan:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(shop.activePlan??shop.requestedPlan)!=="PRO"||(viewer.type!=="ADMIN"&&(viewer.barberShopId!==shop.id||!["OWNER","MANAGER"].includes(viewer.role))))throw Error("Acesso não autorizado.");
  if(!await prisma.barberShopUnit.findFirst({where:{id:unit,barberShopId:shop.id,active:true},select:{id:true}}))throw Error("Filial inválida.");
  let uploaded="";
  const file=form.get("logoFile");
  if(mode==="save"&&file instanceof File&&file.size>0){
   if(file.size>2*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type))throw Error("Use PNG, JPEG ou WebP até 2 MB.");
   const bytes=Buffer.from(await file.arrayBuffer()),hex=bytes.subarray(0,12).toString("hex");
   if(!(file.type==="image/png"&&hex.startsWith("89504e470d0a1a0a")||file.type==="image/jpeg"&&hex.startsWith("ffd8ff")||file.type==="image/webp"&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP"))throw Error("Formato de imagem inválido.");
   const blob=process.env.BLOB_READ_WRITE_TOKEN;
   if(blob){const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";uploaded=(await put("totem/"+shop.id+"/"+unit+"/logo."+ext,file,{access:"public",addRandomSuffix:true,contentType:file.type,token:blob})).url;}
   else {if(file.size>200*1024)throw Error("Sem armazenamento externo, use uma imagem de até 200 KB.");uploaded="data:"+file.type+";base64,"+bytes.toString("base64");}
  }
  await prisma.$transaction(async tx=>{
   const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id}});
   if(fresh.status!=="APPROVED"||!fresh.accessReleased||(fresh.activePlan??fresh.requestedPlan)!=="PRO")throw Error("Acesso indisponível.");
   const before=readTotems(fresh.enabledFeatures)[unit];
   const cfg:import("@/lib/totem-config").TotemConfig=before??{token:randomBytes(32).toString("hex"),enabled:false,name:fresh.tradeName,welcome:"Bem-vindo! Escolha seu atendimento.",logo:"",accent:"#174858",background:"#f2f5f7",text:"#182330"};
   if(mode==="save"){cfg.name=clean(form.get("name"),100)||fresh.tradeName;cfg.welcome=clean(form.get("welcome"),400);cfg.accent=color(form.get("accent"),cfg.accent);cfg.background=color(form.get("background"),cfg.background);cfg.text=color(form.get("text"),cfg.text);cfg.backgroundMode=backgroundMode(form.get("backgroundMode"));cfg.backgroundEnd=color(form.get("backgroundEnd"),cfg.background);cfg.gradientAngle=gradientAngle(Number(form.get("gradientAngle")??135));cfg.surface=color(form.get("surface"),cfg.background);cfg.buttonText=form.get("buttonTextMode")==="custom"?color(form.get("buttonText"),""):"";cfg.enabled=form.get("enabled")==="on";cfg.logoPosition=form.get("logoPosition")==="left"?"left":form.get("logoPosition")==="right"?"right":"center";cfg.logoSize=Math.max(48,Math.min(200,Number(form.get("logoSize"))||100));cfg.logo=form.get("removeLogo")==="on"?"":uploaded||cfg.logo;}
   else if(mode==="rotate"){cfg.token=randomBytes(32).toString("hex");}
   else if(mode==="disable"){cfg.enabled=false;}
   else throw Error("Operação inválida.");
   publicPath=totemPath(tenant,unit,cfg.token);
   await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:totemRoot(fresh.enabledFeatures,unit,cfg) as Prisma.InputJsonValue}});
   await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"TOTEM_SETTINGS_UPDATED",details:{unitId:unit,mode,enabled:cfg.enabled}}});
  },{isolationLevel:"Serializable"});
 }catch(e){error=e instanceof Error?e.message.slice(0,160):"Não foi possível salvar.";}
 if(!error&&publicPath)revalidatePath(publicPath);
 revalidatePath(path);redirect(path+"?"+new URLSearchParams({filial:unit,...(error?{erroTotem:error}:{okTotem:"1"})}));
}
