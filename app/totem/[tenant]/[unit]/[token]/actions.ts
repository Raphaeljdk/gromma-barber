"use server";
import {prisma} from "@/lib/prisma";
import {readWorkspace,writeWorkspace,workspaceId} from "@/lib/erp-workspace";
import {clean,readTotems,totemPath,validRequestDay,validTotemToken,phoneDigits} from "@/lib/totem-config";
import {dayKey} from "@/lib/customer-reports-model";
import {redirect} from "next/navigation";
export async function requestTotemAppointment(form:FormData){
 const tenant=clean(form.get("tenant"),80).toUpperCase(),unit=clean(form.get("unit"),80),token=clean(form.get("token"),64);
 const path=totemPath(tenant,unit,token);let ok=false;
 try{
  if(!validTotemToken(token))throw Error("Link inválido");
  const name=clean(form.get("name"),100),phone=phoneDigits(clean(form.get("phone"),30)),service=clean(form.get("service"),80),barber=clean(form.get("barber"),80),day=clean(form.get("day"),10),time=clean(form.get("time"),5);
  if(name.length<3||!/^\d{10,11}$/.test(phone)||!validRequestDay(day,dayKey(new Date()))||time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error("Dados inválidos");
  await prisma.$transaction(async tx=>{
   const shop=await tx.barberShop.findUnique({where:{tenantCode:tenant}});
   const cfg=shop?readTotems(shop.enabledFeatures)[unit]:null;
   if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(shop.activePlan??shop.requestedPlan)!=="PRO"||!cfg?.enabled||cfg.token!==token)throw Error("Link indisponível");
   const ws=readWorkspace(shop.enabledFeatures);
   const [u,s,b]=await Promise.all([tx.barberShopUnit.findFirst({where:{id:unit,barberShopId:shop.id,active:true},select:{id:true}}),tx.service.findFirst({where:{id:service,barberShopId:shop.id,active:true},select:{id:true}}),barber?tx.shopUser.findFirst({where:{id:barber,barberShopId:shop.id,active:true,role:{in:["BARBER","OWNER","MANAGER"]},OR:[{unitId:unit},{unitId:null}]},select:{id:true}}):Promise.resolve(null)]);
   if(!u||!s||ws.serviceCatalogSettings[service]?.hidden||(barber&&!b))throw Error("Seleção inválida");
   const existing=ws.waitlist.filter(w=>w.unitId===unit);
   if(existing.some(w=>phoneDigits(w.phone)===phone&&w.requestedDate===day&&w.serviceId===service))return;
   if(existing.length>=200||existing.filter(w=>w.notes.startsWith("Totem")&&Date.now()-Date.parse(w.createdAt)<60000).length>=8)throw Error("Fila indisponível");
   ws.waitlist.push({id:workspaceId("totem"),customerName:name,phone,serviceId:service,barberId:barber||null,unitId:unit,requestedDate:day,notes:"Totem · solicitação de agendamento"+(time?" · horário desejado "+time:""),createdAt:new Date().toISOString()});
   await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(shop.enabledFeatures,ws)}});
  },{isolationLevel:"Serializable"});
  ok=true;
 }catch{}
 redirect(path+(ok?"?enviado=1":"?erro=1"));
}
