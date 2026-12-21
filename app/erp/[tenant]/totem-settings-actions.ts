"use server";
import {randomBytes} from "node:crypto";
import {Prisma} from "@prisma/client";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {readTotems,totemRoot,totemLayout,clean,color,backgroundMode,gradientAngle,totemPath} from "@/lib/totem-config";
async function persistTotem(form:FormData){
 const tenant=clean(form.get("tenantCode"),80).toUpperCase(),unit=clean(form.get("unitId"),80),mode=clean(form.get("mode"),20),path="/erp/"+encodeURIComponent(tenant)+"/totem-personalizacao";
 const viewer=await requireTenantAccess(tenant);
 let error="",publicPath="",saved:Omit<import("@/lib/totem-config").TotemConfig,"token">|null=null;
 try{
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true,activePlan:true,requestedPlan:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(shop.activePlan??shop.requestedPlan)!=="PRO"||(viewer.type!=="ADMIN"&&(viewer.barberShopId!==shop.id||!["OWNER","MANAGER"].includes(viewer.role))))throw Error("Acesso não autorizado.");
  if(!await prisma.barberShopUnit.findFirst({where:{id:unit,barberShopId:shop.id,active:true},select:{id:true}}))throw Error("Filial inválida.");
  let uploaded="";
  const file=form.get("logoFile");
  if(mode==="save"&&file&&typeof file!=="string"&&file.size>0){
   if(file.size>2*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type))throw Error("Use PNG, JPEG ou WebP até 2 MB.");
   const bytes=Buffer.from(await file.arrayBuffer()),hex=bytes.subarray(0,12).toString("hex");
   if(!(file.type==="image/png"&&hex.startsWith("89504e470d0a1a0a")||file.type==="image/jpeg"&&hex.startsWith("ffd8ff")||file.type==="image/webp"&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP"))throw Error("Formato de imagem inválido.");
   // The editor sends a compressed, validated raster, persisted with the branch settings.
   // No dependency on a Blob store or external public URL.
   if(file.size>200*1024)throw Error("A imagem precisa ser otimizada. Selecione novamente o logotipo.");
   uploaded="data:"+file.type+";base64,"+bytes.toString("base64");
  }
  for(let attempt=0;;attempt++){try{saved=await prisma.$transaction(async tx=>{
   const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id}});
   if(fresh.status!=="APPROVED"||!fresh.accessReleased||(fresh.activePlan??fresh.requestedPlan)!=="PRO")throw Error("Acesso indisponível.");
   const before=readTotems(fresh.enabledFeatures)[unit];
   const cfg:import("@/lib/totem-config").TotemConfig=before??{token:randomBytes(32).toString("hex"),enabled:false,name:fresh.tradeName,welcome:"Bem-vindo! Escolha seu atendimento.",logo:"",accent:"#174858",background:"#f2f5f7",text:"#182330"};
   if(mode==="save"){if(form.has("layout"))cfg.layout=totemLayout(form.get("layout"));cfg.name=clean(form.get("name"),100)||fresh.tradeName;cfg.welcome=clean(form.get("welcome"),400);cfg.accent=color(form.get("accent"),cfg.accent);cfg.background=color(form.get("background"),cfg.background);cfg.text=color(form.get("text"),cfg.text);cfg.backgroundMode=backgroundMode(form.get("backgroundMode"));cfg.backgroundEnd=color(form.get("backgroundEnd"),cfg.background);cfg.gradientAngle=gradientAngle(Number(form.get("gradientAngle")??135));cfg.surface=color(form.get("surface"),cfg.background);cfg.buttonText=form.get("buttonTextMode")==="custom"?color(form.get("buttonText"),""):"";cfg.enabled=form.get("enabled")==="on";cfg.logoPosition=form.get("logoPosition")==="left"?"left":form.get("logoPosition")==="right"?"right":"center";cfg.logoSize=Math.max(48,Math.min(200,Number(form.get("logoSize"))||100));cfg.logo=form.get("removeLogo")==="on"?"":uploaded||cfg.logo;}
   else if(mode==="rotate"){cfg.token=randomBytes(32).toString("hex");}
   else if(mode==="disable"){cfg.enabled=false;}
   else throw Error("Operação inválida.");
   publicPath=totemPath(tenant,unit,cfg.token);
   const updated=await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:totemRoot(fresh.enabledFeatures,unit,cfg) as Prisma.InputJsonValue},select:{enabledFeatures:true}});
   const confirmed=readTotems(updated.enabledFeatures)[unit];if(!confirmed||confirmed.logo!==cfg.logo||confirmed.accent!==cfg.accent||confirmed.background!==cfg.background||confirmed.text!==cfg.text||confirmed.backgroundMode!==cfg.backgroundMode&&mode==="save"||confirmed.enabled!==cfg.enabled)throw Error("Não foi possível confirmar a gravação.");
   const expected=readTotems(totemRoot(fresh.enabledFeatures,unit,cfg))[unit];
   if(JSON.stringify(confirmed)!==JSON.stringify(expected))throw Error("Não foi possível confirmar todas as configurações.");
   const {token:_,...visible}=confirmed;
   await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"TOTEM_SETTINGS_UPDATED",details:{unitId:unit,mode,enabled:cfg.enabled}}});
   return visible;
  },{isolationLevel:"Serializable"});break;}catch(e){if(!(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==="P2034")||attempt>=2)throw e;}}
 }catch(e){error=e instanceof Error&&!/prisma|invocation|transaction|database|constraint|connection/i.test(e.message)?e.message.slice(0,160):"Não foi possível salvar. Tente novamente.";saved=null;}
 if(!error&&publicPath)revalidatePath(publicPath);
 if(!error)revalidatePath(path);
 return {error,saved,path,unit};
}
export async function saveTotemEditor(form:FormData){
 form.set("mode","save");
 const result=await persistTotem(form);
 return result.error||!result.saved?{ok:false as const,error:result.error||"Não foi possível confirmar o salvamento."}:{ok:true as const,config:result.saved};
}
export async function saveTotem(form:FormData){
 const {error,path,unit}=await persistTotem(form);
 redirect(path+"?"+new URLSearchParams({filial:unit,...(error?{erroTotem:error}:{okTotem:"1"})}));
}
