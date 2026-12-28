import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { readWorkspace } from "@/lib/erp-workspace";
import { hasStaffPermission } from "@/lib/role-permissions";
import { fiscalXmlMetadata, matchesFiscalDirection, validFiscalDate } from "@/lib/fiscal-xml-export";
import { zipFiscalFiles } from "@/lib/fiscal-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (message: string, status: number) => new Response(message, { status, headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await params;
  const tenantCode = tenant.toUpperCase();
  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findUnique({ where: { tenantCode }, select: { id: true, document: true, enabledFeatures: true, status: true, accessReleased: true, units: { select: { id: true } } } });
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased || (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) return reply("Acesso negado",403);
  const ws = readWorkspace(shop.enabledFeatures);
  if (viewer.type === "TENANT" && !hasStaffPermission(viewer.role, ws.rolePermissions, "VIEW_FINANCE")) return reply("Sem permissão",403);
  const q = new URL(request.url).searchParams;
  const direction = q.get("tipo"), from = q.get("de") ?? "", to = q.get("ate") ?? "", unitId = q.get("filial") ?? "";
  if(viewer.type==="TENANT"&&viewer.role!=="OWNER"){
    const staff=await prisma.shopUser.findFirst({where:{id:viewer.userId,barberShopId:shop.id,active:true},select:{unitId:true}});
    if(!staff||(staff.unitId&&unitId!==staff.unitId))return reply("Filial não autorizada.",403);
  }
  if ((direction !== "entrada" && direction !== "saida") || !validFiscalDate(from) || !validFiscalDate(to) || from > to || (unitId && !shop.units.some(u => u.id === unitId))) return reply("Confira o período, o tipo e a filial.",400);
  const docs = unitId ? [ws.unitPolicies[unitId]?.legalDocument || (shop.units.length === 1 ? shop.document : "")] : [shop.document, ...shop.units.map(u => ws.unitPolicies[u.id]?.legalDocument ?? "")];
  if (!docs.some(d => /^\d{14}$/.test(d.replace(/\D/g,"")))) return reply("Configure o CNPJ da filial antes de exportar.",422);
  const files = new Map<string, Buffer>();
  // Existing accounting uploads can be exported even before the new invoice flow is used.
  for (const doc of ws.accountingXmlDocuments) {
    const buffer=Buffer.from(doc.xmlBase64,"base64"), meta=fiscalXmlMetadata(buffer.toString("utf8"));
    if (meta && meta.issueDate>=from && meta.issueDate<=to && matchesFiscalDirection(meta,docs,direction)) files.set(meta.accessKey,buffer);
  }
  if (direction === "entrada") {
    const archives = await prisma.adminAuditLog.findMany({ where: { barberShopId: shop.id, action: "STOCK_INVOICE_XML_ARCHIVED", AND: [
      { details: { path:["issueDate"], gte:from } }, { details: { path:["issueDate"], lte:to } },
      ...(unitId ? [{ details: { path:["unitId"], equals:unitId } }] : []),
    ] }, select: { details:true }, take:201 });
    if (archives.length>200) return reply("Mais de 200 documentos no período. Selecione um intervalo menor.",422);
    for (const archive of archives) {
      const d=archive.details;
      if (!d || typeof d!=="object" || Array.isArray(d) || typeof d.xmlBase64!=="string") continue;
      const buffer=Buffer.from(d.xmlBase64,"base64"),meta=fiscalXmlMetadata(buffer.toString("utf8"));
      if (meta && meta.issueDate>=from && meta.issueDate<=to && matchesFiscalDirection(meta,docs,direction)) files.set(meta.accessKey,buffer);
    }
  }
  if (!files.size) return reply("Nenhum XML com protocolo de autorização encontrado para o período e filial. Importe os arquivos originais no estoque ou Portal do Contador.",404);
  if ([...files.values()].reduce((n,b)=>n+b.length,0)>12_000_000) return reply("Arquivo muito grande. Selecione um período menor.",422);
  const zip=zipFiscalFiles([...files].map(([key,data])=>({name:key+".xml",data})));
  return new Response(new Uint8Array(zip), { headers: { "Content-Type":"application/zip", "Content-Disposition":'attachment; filename="gromma-xml-'+direction+'-'+from+'-'+to+'.zip"', "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff" } });
}
