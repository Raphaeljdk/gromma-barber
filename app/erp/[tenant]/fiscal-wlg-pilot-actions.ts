"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { readFiscalDraft,WLG_PROFILE_KIND } from "@/lib/wlg-fiscal-config";
import { PILOT_KIND,CERT_KIND,TEST_KIND,NFCE_TEST_KIND,pilotAllowed,parseRecord,uuid,issuerPayload,certificateForm,nfseTestPayload,nfceTestPayload,createPilotClient } from "@/lib/wlg-pilot-client";

export async function runWlgPilot(form:FormData){
  const tenant=String(form.get("tenantCode")??"").trim().toUpperCase(),unitId=String(form.get("unitId")??"");
  const path="/erp/"+encodeURIComponent(tenant)+"/financeiro-gromma-nf";
  const back=path+"?fiscalTab=config&fiscalUnit="+encodeURIComponent(unitId)+"&pilotResult=";
  const actor=await requireTenantAccess(tenant);
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true,isDemo:true}});
  // Only the actual authenticated owner may authorize transmission. No admin impersonation.
  if(!shop||shop.isDemo||shop.status!=="APPROVED"||!shop.accessReleased||actor.type!=="TENANT"||actor.role!=="OWNER"||actor.barberShopId!==shop.id||unitId.length>100)redirect(back+"blocked");
  const unit=await prisma.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shop.id,active:true},select:{id:true}});
  if(!unit)redirect(back+"blocked");
  const key=(kind:string)=>({shop:shop.id,kind,subject:unit.id});
  const read=async(kind:string)=>parseRecord((await prisma.centralItem.findUnique({where:{shop_kind_subject:key(kind)},select:{data:true}}))?.data);
  const profile=await prisma.centralItem.findUnique({where:{shop_kind_subject:key(WLG_PROFILE_KIND)},select:{data:true}});
  const draft=readFiscalDraft(profile?.data);
  if(!draft||!pilotAllowed(shop.id,unit.id,draft.cnpj))redirect(back+"blocked");
  const claimKey={shop:"__wlg_homologacao__",kind:"wlg-pilot-global-claim-v1",subject:draft.cnpj};
  const action=form.get("operation");
  let result="error";
  // Persistent, unique reservation before all external writes. No automatic retries after uncertain results.
  let reserved:string|null=null;
  const save=async(kind:string,data:Record<string,unknown>)=>prisma.centralItem.update({where:{shop_kind_subject:key(kind)},data:{data:JSON.stringify({...data,cnpj:draft.cnpj,updatedAt:new Date().toISOString()}),actor:actor.email}});
  const reserve=async(kind:string)=>{await prisma.centralItem.create({data:{...key(kind),actor:actor.email,data:JSON.stringify({status:"PENDING",cnpj:draft.cnpj,updatedAt:new Date().toISOString()})}});reserved=kind;};
  try{
    const client=createPilotClient(shop.id,unit.id,draft.cnpj);
    if(action==="register"){
      if(form.get("consent")!=="on")throw Error("CONSENT");
      const payload=issuerPayload(draft,form);
      await prisma.$transaction(async tx=>{
        // Claim CNPJ account-wide and unit-specific binding atomically; never adopt an existing remote company implicitly.
        await tx.centralItem.create({data:{...claimKey,actor:actor.email,data:JSON.stringify({shopId:shop.id,unitId:unit.id})}});
        await tx.centralItem.create({data:{...key(PILOT_KIND),actor:actor.email,data:JSON.stringify({status:"PENDING",cnpj:draft.cnpj})}});
      },{isolationLevel:"Serializable"});
      reserved=PILOT_KIND;
      const empresaId=await client.register(payload);
      await save(PILOT_KIND,{status:"REGISTERED",empresaId});
      result="registered";
    }else{
      const issuer=await read(PILOT_KIND);
      const claim=parseRecord((await prisma.centralItem.findUnique({where:{shop_kind_subject:claimKey},select:{data:true}}))?.data);
      if(issuer.status!=="REGISTERED"||issuer.cnpj!==draft.cnpj||!uuid(issuer.empresaId)||claim.shopId!==shop.id||claim.unitId!==unit.id)throw Error("NO_ISSUER");
      if(action==="certificate"){
        if(form.get("consent")!=="on")throw Error("CONSENT");
        const body=certificateForm(form);
        await reserve(CERT_KIND);
        const cert=await client.upload(issuer.empresaId,body);
        await save(CERT_KIND,{status:"VALID",expiry:cert.validadeFim});
        result="certificate";
      }else if(action==="nfse"){
        // This endpoint may use a company-level environment setting. A dedicated WLG pilot emitter and explicit confirmation are mandatory.
        if(form.get("consent")!=="on"||process.env.WLG_PILOT_NFSE_ENABLED!=="true")throw Error("BLOCKED");
        const cert=await read(CERT_KIND);
        if(cert.status!=="VALID"||cert.cnpj!==draft.cnpj)throw Error("NO_CERT");
        const payload=nfseTestPayload(draft,form);
        await reserve(TEST_KIND);
        const noteId=await client.emitNfse(issuer.empresaId,payload);
        await save(TEST_KIND,{status:"PROCESSANDO",noteId});
        result="sent";
      }else if(action==="nfce"){
        if(form.get("consent")!=="on"||process.env.WLG_PILOT_NFCE_ENABLED!=="true")throw Error("BLOCKED");
        const cert=await read(CERT_KIND);
        if(cert.status!=="VALID"||cert.cnpj!==draft.cnpj)throw Error("NO_CERT");
        const payload=nfceTestPayload(draft,form);
        await reserve(NFCE_TEST_KIND);
        const operationId=await client.emitNfce(issuer.empresaId,payload);
        await save(NFCE_TEST_KIND,{status:"PROCESSANDO",operationId,serie:payload.ide.serie,numero:payload.ide.numero});
        result="sent";
      }else if(action==="statusNfce"){
        const note=await read(NFCE_TEST_KIND);
        if(note.cnpj!==draft.cnpj||!uuid(note.operationId)||typeof note.serie!=="number"||typeof note.numero!=="number")throw Error("NO_NOTE");
        const status=await client.nfceStatus(issuer.empresaId,note.operationId,note.serie,note.numero);
        await save(NFCE_TEST_KIND,{...status,operationId:note.operationId,serie:note.serie,numero:note.numero});
        result="refreshed";
      }else if(action==="status"){
        const note=await read(TEST_KIND);
        if(note.cnpj!==draft.cnpj||!uuid(note.noteId))throw Error("NO_NOTE");
        const status=await client.status(issuer.empresaId,note.noteId);
        await save(TEST_KIND,{...status,noteId:note.noteId});
        result="refreshed";
      }else throw Error("INVALID");
    }
  }catch{
    // No external response, password, file or HTTP body is written to logs or database.
    if(reserved)try{await save(reserved,{status:"REVIEW_REQUIRED"});}catch{/* retain pending reservation */}
    result=reserved?"review":"error";
  }
  revalidatePath(path);
  redirect(back+result);
}
