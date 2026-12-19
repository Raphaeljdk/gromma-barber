"use server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { readWorkspace } from "@/lib/erp-workspace";
import { hasStaffPermission } from "@/lib/role-permissions";
import { GOAL_METRICS, goalCents, isMonth, readGoalBook, updateGoalBook, type Goals } from "@/lib/commercial-performance-model";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

export async function savePerformanceGoals(form:FormData) {
  const tenantCode=String(form.get("tenantCode")??"").trim().toUpperCase();
  const viewer=await requireTenantAccess(tenantCode);
  if(viewer.type==="TENANT"&&!["OWNER","MANAGER"].includes(viewer.role))notFound();
  const month=String(form.get("month")??"");
  const scope=String(form.get("scope")??"");
  const professional=scope==="professional"?String(form.get("professional")??"").trim():null;
  const view=scope==="shop"?"meta-barbearia":"meta-profissional";
  const path="/erp/"+encodeURIComponent(tenantCode);
  const query=new URLSearchParams({view,month,...(professional?{profissional:professional}:{})});
  if(!isMonth(month)||!["shop","professional"].includes(scope)||(scope==="professional"&&(!professional||professional.length>100)))redirect(path+"/performance?view="+view+"&erro=meta");
  try {
    const goals:Goals={};
    for(const {key} of GOAL_METRICS){
      const amount=goalCents(form.get(key));
      if(amount!==undefined)goals[key]=amount;
    }
    await prisma.$transaction(async tx=>{
      const shop=await tx.barberShop.findUnique({where:{tenantCode},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
      if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(viewer.type==="TENANT"&&viewer.barberShopId!==shop.id))throw new Error("Tenant inválido");
      const ws=readWorkspace(shop.enabledFeatures);
      let restrictedUnit:string|null=null;
      if(viewer.type==="TENANT"){
        const current=await tx.shopUser.findFirst({where:{id:viewer.userId,barberShopId:shop.id,active:true},select:{role:true,unitId:true}});
        restrictedUnit=current?.role==="MANAGER"?current.unitId:null;
        if(restrictedUnit&&!professional)throw Error("Acesso restrito à filial");
        if(!current||!["OWNER","MANAGER"].includes(current.role)||
          !hasStaffPermission(current.role,ws.rolePermissions,"VIEW_REPORTS")||
          !hasStaffPermission(current.role,ws.rolePermissions,"VIEW_FINANCE")) throw new Error("Acesso não autorizado");
      }
      if(professional){
        const target=await tx.shopUser.findFirst({where:{id:professional,barberShopId:shop.id,...(restrictedUnit?{unitId:restrictedUnit}:{}),active:true,role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true}});
        if(!target)throw new Error("Profissional inválido");
      }
      const root=shop.enabledFeatures&&typeof shop.enabledFeatures==="object"&&!Array.isArray(shop.enabledFeatures)?shop.enabledFeatures:{};
      const book=readGoalBook(root);
      const previous=professional?book[month]?.professionals?.[professional]:book[month]?.shop;
      const updated=updateGoalBook(book,month,professional,goals);
      await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:{...root,performanceGoals:updated} as Prisma.InputJsonValue}});
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"PERFORMANCE_GOALS_UPDATED",details:{month,scope,professionalId:professional,previous:previous??{},goals} as Prisma.InputJsonValue}});
    },{isolationLevel:"Serializable"});
  }catch{
    query.set("erro","meta");
    redirect(path+"/performance?"+query.toString());
  }
  revalidatePath(path+"/performance");
  revalidatePath(path+"/profissional");
  query.set("ok","meta");
  redirect(path+"/performance?"+query.toString());
}
