import {prisma} from "@/lib/prisma";
import {readWorkspace} from "@/lib/erp-workspace";
import {validatePrivateToken} from "@/lib/loyalty";
import {detailsOf} from "@/lib/inventory-notifications";
export const dynamic="force-dynamic";
const denied=()=>new Response("Documento não encontrado",{status:404,headers:{"Cache-Control":"private, no-store"}});
export async function GET(_request:Request,{params}:{params:Promise<{tenant:string;token:string;entryId:string}>}){
 const {tenant,token,entryId}=await params;
 const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant.toUpperCase()},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased)return denied();
 const ws=readWorkspace(shop.enabledFeatures),access=validatePrivateToken(ws,token);
 if(!access||!ws.clubCharges.some(c=>c.entryId===entryId&&c.customerId===access.customerId))return denied();
 const customer=await prisma.customer.findFirst({where:{id:access.customerId,barberShopId:shop.id,active:true},select:{id:true}});
 const entry=await prisma.financialEntry.findFirst({where:{id:entryId,barberShopId:shop.id,type:"RECEIVABLE",status:{in:["PAID","PENDING"]}},select:{id:true}});
 if(!customer||!entry)return denied();
 const doc=await prisma.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CLUB_NFSE_ATTACHED",AND:[{details:{path:["entryId"],equals:entryId}},{details:{path:["customerId"],equals:access.customerId}}]},select:{details:true}});
 const meta=detailsOf(doc?.details);if(typeof meta.payloadId!=="string")return denied();
 const payload=await prisma.adminAuditLog.findFirst({where:{id:meta.payloadId,barberShopId:shop.id,action:"CLUB_NFSE_PDF",AND:[{details:{path:["entryId"],equals:entryId}},{details:{path:["customerId"],equals:access.customerId}}]},select:{details:true}});
 const d=detailsOf(payload?.details);if(typeof d.pdfBase64!=="string")return denied();
 return new Response(new Uint8Array(Buffer.from(d.pdfBase64,"base64")),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="nfse-assinatura.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
}
