import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{tenant:string;id:string}>}){
 const {tenant,id}=await params,tenantCode=tenant.toUpperCase();
 const actor=await requireTenantAccess(tenantCode);
 const shop=await prisma.barberShop.findUnique({where:{tenantCode},select:{id:true,status:true,accessReleased:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(actor.type==="TENANT"&&(actor.barberShopId!==shop.id||!["OWNER","ACCOUNTANT"].includes(actor.role))))return new Response("Acesso negado",{status:403});
 const item=await prisma.adminAuditLog.findFirst({where:{id,barberShopId:shop.id,action:"ACCOUNTANT_DOCUMENT_SHARED"},select:{details:true}});
 const d=item?.details;
 if(!d||typeof d!=="object"||Array.isArray(d)||typeof d.pdfBase64!=="string")return new Response("Não encontrado",{status:404});
 return new Response(new Uint8Array(Buffer.from(d.pdfBase64,"base64")),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="gromma-documento.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
