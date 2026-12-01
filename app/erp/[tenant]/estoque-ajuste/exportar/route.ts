import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { validFiscalDate } from "@/lib/fiscal-xml-export";
import { formatQuantityMilli } from "@/lib/stock-balance";
import { downloadReport } from "@/lib/financial-report-files";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(message:string,status:number)=>new Response(message,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request,{params}:{params:Promise<{tenant:string}>}){
 const {tenant}=await params,tenantCode=tenant.toUpperCase(),viewer=await requireTenantAccess(tenantCode);
 const shop=await prisma.barberShop.findUnique({where:{tenantCode},select:{id:true,status:true,accessReleased:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(viewer.type==="TENANT"&&(viewer.barberShopId!==shop.id||!["OWNER","MANAGER"].includes(viewer.role))))return reply("Acesso negado",403);
 const q=new URL(request.url).searchParams,unit=q.get("unit")??"",product=q.get("product")??"",from=q.get("de")??"",to=q.get("ate")??"",direction=q.get("direcao")??"";
 if((from&&!validFiscalDate(from))||(to&&!validFiscalDate(to))||(from&&to&&from>to)||!["","positivo","negativo"].includes(direction))return reply("Filtros inválidos",400);
 if(unit&&!await prisma.barberShopUnit.findFirst({where:{id:unit,barberShopId:shop.id},select:{id:true}}))return reply("Filial inválida",400);
 if(product&&!await prisma.product.findFirst({where:{id:product,barberShopId:shop.id},select:{id:true}}))return reply("Produto inválido",400);
 const filters:Prisma.AdminAuditLogWhereInput[]=[...(unit?[{details:{path:["unitId"],equals:unit}}]:[]),...(product?[{details:{path:["productId"],equals:product}}]:[]),...(direction==="positivo"?[{details:{path:["differenceMilli"],gt:0}}]:direction==="negativo"?[{details:{path:["differenceMilli"],lt:0}}]:[])];
 const rows=await prisma.adminAuditLog.findMany({where:{barberShopId:shop.id,action:"STOCK_ADJUSTMENT_APPLIED",AND:filters,...(from||to?{createdAt:{...(from?{gte:new Date(from+"T00:00:00-03:00")}:{}),...(to?{lt:new Date(Date.parse(to+"T00:00:00-03:00")+86400000)}:{})}}:{})},orderBy:{createdAt:"desc"},take:5001});
 if(rows.length>5000)return reply("Selecione um período menor (limite de 5.000 ajustes).",422);
 const amount=(v:unknown)=>typeof v==="number"?formatQuantityMilli(v):"";
 const data=rows.map(row=>{const d=row.details&&typeof row.details==="object"&&!Array.isArray(row.details)?row.details:{};return [row.createdAt.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}),row.adminEmail,String(d.unitName??""),String(d.productName??""),String(d.sku??""),amount(d.currentMilli),amount(d.countedMilli),amount(d.differenceMilli),String(d.reason??""),String(d.note??"")];});
 return downloadReport("xlsx","Ajustes de estoque",from||"Sem início",to||"Sem fim",["Data","Responsável","Filial","Produto","SKU","Antes","Depois","Diferença","Motivo","Observação"],data,"gromma-ajustes-estoque");
}
