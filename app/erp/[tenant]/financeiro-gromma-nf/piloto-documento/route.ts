import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { readFiscalDraft,WLG_PROFILE_KIND } from "@/lib/wlg-fiscal-config";
import { PILOT_KIND,TEST_KIND,NFCE_TEST_KIND,parseRecord,pilotAllowed,uuid,createPilotClient } from "@/lib/wlg-pilot-client";

export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{tenant:string}>}){
  const tenant=(await params).tenant.trim().toUpperCase(),url=new URL(request.url);
  const unitId=url.searchParams.get("unit")??"",type=url.searchParams.get("type"),format=url.searchParams.get("format");
  const denied=()=>new Response("Documento indisponível.",{status:404,headers:{"Cache-Control":"no-store"}});
  if(!unitId||unitId.length>100||(type!=="nfse"&&type!=="nfce")||(format!=="xml"&&format!=="pdf"))return denied();
  const actor=await requireTenantAccess(tenant);
  if(actor.type!=="TENANT"||actor.role!=="OWNER")return denied();
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,accessReleased:true,status:true,isDemo:true}});
  if(!shop||shop.isDemo||shop.id!==actor.barberShopId||shop.status!=="APPROVED"||!shop.accessReleased)return denied();
  const unit=await prisma.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shop.id,active:true},select:{id:true}});if(!unit)return denied();
  const read=async(kind:string)=>(await prisma.centralItem.findUnique({where:{shop_kind_subject:{shop:shop.id,kind,subject:unit.id}},select:{data:true}}))?.data;
  const draft=readFiscalDraft(await read(WLG_PROFILE_KIND));if(!draft||!pilotAllowed(shop.id,unit.id,draft.cnpj))return denied();
  const issuer=parseRecord(await read(PILOT_KIND)),note=parseRecord(await read(type==="nfse"?TEST_KIND:NFCE_TEST_KIND));
  const claim=parseRecord((await prisma.centralItem.findUnique({where:{shop_kind_subject:{shop:"__wlg_homologacao__",kind:"wlg-pilot-global-claim-v1",subject:draft.cnpj}},select:{data:true}}))?.data);
  if(claim.shopId!==shop.id||claim.unitId!==unit.id||issuer.status!=="REGISTERED"||issuer.cnpj!==draft.cnpj||!uuid(issuer.empresaId)||note.cnpj!==draft.cnpj||note.status!=="AUTORIZADA")return denied();
  try{
    const client=createPilotClient(shop.id,unit.id,draft.cnpj);
    let bytes:Uint8Array;
    if(type==="nfse"&&uuid(note.noteId))bytes=await client.downloadNfse(issuer.empresaId,note.noteId,format);
    else if(type==="nfce"&&uuid(note.operationId)&&typeof note.serie==="number"&&typeof note.numero==="number")bytes=await client.downloadNfce(issuer.empresaId,note.operationId,note.serie,note.numero,format);
    else return denied();
    return new Response(Buffer.from(bytes),{headers:{"Content-Type":format==="xml"?"application/xml":"application/pdf","Content-Disposition":'attachment; filename="'+type+'-homologacao.'+format+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
  }catch{return denied();}
}
