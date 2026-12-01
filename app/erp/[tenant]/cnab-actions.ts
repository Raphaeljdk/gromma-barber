"use server";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {readWorkspace} from "@/lib/erp-workspace";
import {parseCnab240,cnabReference,cnabAccountMatches} from "@/lib/bank-cnab";
import {createHash} from "node:crypto";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
export async function reconcileCnab(form:FormData){
 const tenant=String(form.get("tenantCode")??"").trim().toUpperCase(),actor=await requireTenantAccess(tenant);
 const path="/erp/"+encodeURIComponent(tenant)+"/financeiro-contas-receber";
 const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(actor.type==="TENANT"&&(actor.barberShopId!==shop.id||actor.role!=="OWNER")))redirect(path+"?erro=permissao");
 const file=form.get("cnab"),accountId=String(form.get("accountId")??"");
 if(!(file instanceof File)||file.size<240||file.size>650000||form.get("confirm")!=="1")redirect(path+"?erro=cnab");
 let result={matched:0,pending:0,duplicates:0,ignored:0};
 try{
  const buffer=Buffer.from(await file.arrayBuffer()),parsed=parseCnab240(buffer.toString("latin1"));
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if(parsed.settlements.some(r=>r.credit>today))throw Error("Crédito futuro");
  result=await prisma.$transaction(async tx=>{
   const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id},select:{enabledFeatures:true}});
   const ws=readWorkspace(fresh.enabledFeatures),account=ws.financialBankAccounts.find(a=>a.id===accountId&&a.active);
   if(!account||Number(account.bankCode)!==Number(parsed.bank)||account.ownerCnpj.replace(/\D/g,"")!==parsed.cnpj||parsed.settlements.some(r=>!cnabAccountMatches(r,account.agency,account.account)))throw Error("Conta incompatível");
   const entries=await tx.financialEntry.findMany({where:{barberShopId:shop.id,type:"RECEIVABLE",status:{in:["PENDING","PAID"]}},select:{id:true,status:true,dueDate:true,amount:true,unitId:true},take:10001});
   if(entries.length>10000)throw Error("Limite de títulos");
   const relevant=entries.filter(e=>ws.financialEntryMetadata[e.id]?.bankAccountId===accountId&&(!account.unitId||e.unitId===account.unitId));
   const refs=new Map<string,typeof relevant>();
   for(const e of relevant){const key=cnabReference(e.id);refs.set(key,[...(refs.get(key)??[]),e]);}
   const counts=new Map<string,number>();for(const r of parsed.settlements)counts.set(r.reference,(counts.get(r.reference)??0)+1);
   const fileHash=createHash("sha256").update(buffer).digest("hex");
   const prior=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CNAB_RETURN_IMPORTED",details:{path:["fileHash"],equals:fileHash}},select:{id:true}});
   if(prior)return {matched:0,pending:0,duplicates:parsed.settlements.length,ignored:parsed.ignored};
   let matched=0,pending=0,duplicates=0;
   const unmatched:{reference:string;bankTitle:string;amountCents:number;reason:string}[]=[];
   const date=(v:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(v);
   for(const row of parsed.settlements){
    const list=refs.get(row.reference)??[],entry=list[0];
    if(list.length!==1||counts.get(row.reference)!==1||!entry.dueDate||date(entry.dueDate)!==row.due||Math.round(Number(entry.amount)*100)!==row.paid){pending++;unmatched.push({reference:row.reference,bankTitle:row.bankTitle,amountCents:row.paid,reason:"Referência, valor ou vencimento divergente"});continue;}
    if(entry.status==="PAID"){duplicates++;continue;}
    const key=createHash("sha256").update(parsed.bank+"|"+accountId+"|"+row.bankTitle).digest("hex");
    const exists=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CNAB_RECEIVABLE_RECONCILED",details:{path:["transactionKey"],equals:key}},select:{id:true}});
    if(exists){duplicates++;continue;}
    const paidAt=new Date(row.credit+"T12:00:00-03:00");
    const update=await tx.financialEntry.updateMany({where:{id:entry.id,barberShopId:shop.id,type:"RECEIVABLE",status:"PENDING"},data:{status:"PAID",paidAt}});
    if(update.count!==1)throw Error("Conflito de baixa");
    await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"CNAB_RECEIVABLE_RECONCILED",details:{entryId:entry.id,transactionKey:key,bankAccountId:accountId,amountCents:row.paid,paidAt:paidAt.toISOString(),reference:row.reference}}});matched++;
   }
   await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"CNAB_RETURN_IMPORTED",details:{fileHash,bankAccountId:accountId,matched,pending,duplicates,ignored:parsed.ignored,unmatched}}});
   return {matched,pending,duplicates,ignored:parsed.ignored};
  },{isolationLevel:"Serializable"});
 }catch{redirect(path+"?erro=cnab");}
 revalidatePath("/erp/"+encodeURIComponent(tenant),"layout");
 redirect(path+"?"+new URLSearchParams({ok:"cnab",baixados:String(result.matched),pendentes:String(result.pending),duplicados:String(result.duplicates),ignorados:String(result.ignored)}));
}
