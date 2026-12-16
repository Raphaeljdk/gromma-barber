import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { readWorkspace } from "@/lib/erp-workspace";
export const dynamic = "force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{tenant:string;planId:string}>}){
 const {tenant,planId}=await params,tenantCode=tenant.toUpperCase();
 const viewer=await requireTenantAccess(tenantCode);
 const shop=await prisma.barberShop.findUnique({where:{tenantCode},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(viewer.type==="TENANT"&&(viewer.barberShopId!==shop.id||viewer.role!=="OWNER")))return new Response("Acesso negado",{status:403});
 if(!readWorkspace(shop.enabledFeatures).clubPlans.some(p=>p.id===planId))return new Response("Não encontrado",{status:404});
 const file=await prisma.clubPlanContract.findUnique({where:{barberShopId_planId:{barberShopId:shop.id,planId}}});
 if(!file)return new Response("Não encontrado",{status:404});
 return new Response(new Uint8Array(file.content),{headers:{"Content-Type":file.contentType,"Content-Disposition":'attachment; filename="'+file.fileName.replace(/[^a-zA-Z0-9 ._-]/g,"_")+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
