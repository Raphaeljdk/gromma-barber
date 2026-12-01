"use server";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {readWorkspace} from "@/lib/erp-workspace";
import {parseOfx,compatibleAccount,uniqueMatches} from "@/lib/bank-ofx";
import {createHash} from "node:crypto";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
export async function reconcileOfx(form:FormData){
 const tenant=String(form.get("tenantCode")??"").trim().toUpperCase(),actor=await requireTenantAccess(tenant);
 const path="/erp/"+encodeURIComponent(tenant)+"/financeiro-contas-pagar";
 const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(actor.type==="TENANT"&&(actor.barberShopId!==shop.id||actor.role!=="OWNER")))redirect(path+"?erro=permissao");
 const file=form.get("ofx"),accountId=String(form.get("accountId")??"");
 if(!(file instanceof File)||!file.name.toLowerCase().endsWith(".ofx")||file.size>700000||file.size===0||form.get("confirm")!=="1")redirect(path+"?erro=ofx");
 let result={matched:0,pending:0,duplicates:0};
 try{
  const bytes=await file.arrayBuffer();let source=new TextDecoder("utf-8").decode(bytes);
  if(source.includes("\uFFFD"))source=new TextDecoder("windows-1252").decode(bytes);
  const statement=parseOfx(source);
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if(statement.transactions.some(t=>t.date>today))throw Error("Data futura");
  result=await prisma.$transaction(async tx=>{
   const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id},select:{enabledFeatures:true}});
   const ws=readWorkspace(fresh.enabledFeatures),account=ws.financialBankAccounts.find(a=>a.id===accountId&&a.active);
   if(!account||!compatibleAccount(statement,account.bankCode,account.account))throw Error("Conta incompatível");
   const debits=statement.transactions.filter(t=>t.cents<0);
   const dates=[...new Set(debits.map(t=>t.date))].sort();
   if(!dates.length)return {matched:0,pending:0,duplicates:0};
   const entries=await tx.financialEntry.findMany({where:{barberShopId:shop.id,type:"PAYABLE",status:{in:["PENDING","PAID"]},dueDate:{gte:new Date(dates[0]+"T00:00:00-03:00"),lte:new Date(dates[dates.length-1]+"T23:59:59.999-03:00")}},take:10001});
   if(entries.length>10000)throw Error("Período grande");
   const date=(v:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(v);
   const candidates=entries.filter(e=>e.dueDate&&ws.financialEntryMetadata[e.id]?.bankAccountId===accountId&&(!account.unitId||e.unitId===account.unitId)).map(e=>({id:e.id,date:date(e.dueDate!),cents:Math.round(Number(e.amount)*100),description:e.description,status:e.status}));
   const fingerprint=(id:string)=>createHash("sha256").update(statement.bank.replace(/^0+/,"")+"|"+statement.account+"|"+id).digest("hex");
   const ids=debits.map(t=>fingerprint(t.id));
   const previous=await tx.adminAuditLog.findMany({where:{barberShopId:shop.id,action:"OFX_PAYMENT_RECONCILED",OR:ids.map(id=>({details:{path:["transactionKey"],equals:id}}))},select:{details:true}});
   const seen=new Set(previous.flatMap(l=>l.details&&typeof l.details==="object"&&!Array.isArray(l.details)&&typeof l.details.transactionKey==="string"?[l.details.transactionKey]:[]));
   const available=debits.filter(t=>!seen.has(fingerprint(t.id)));
   let matched=0,pending=0;
   const proposals=uniqueMatches(available,candidates);
   for(const p of proposals){
    if(!p.entry){pending++;continue;}
    const paidAt=new Date(p.transaction.date+"T12:00:00-03:00");
    const update=await tx.financialEntry.updateMany({where:{id:p.entry.id,barberShopId:shop.id,type:"PAYABLE",status:"PENDING"},data:{status:"PAID",paidAt}});
    if(update.count!==1)throw Error("Conflito");
    await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"OFX_PAYMENT_RECONCILED",details:{entryId:p.entry.id,transactionKey:fingerprint(p.transaction.id),bankAccountId:accountId,amountCents:Math.abs(p.transaction.cents),paidAt:paidAt.toISOString()}}});matched++;
   }
   const unmatched=proposals.filter(p=>!p.entry).map(p=>({date:p.transaction.date,amountCents:Math.abs(p.transaction.cents),description:p.transaction.description}));
   await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"OFX_RECONCILIATION_IMPORTED",details:{bankAccountId:accountId,matched,pending,duplicates:debits.length-available.length,unmatched}}});
   return {matched,pending,duplicates:debits.length-available.length};
  },{isolationLevel:"Serializable"});
 }catch{redirect(path+"?erro=ofx");}
 revalidatePath("/erp/"+encodeURIComponent(tenant),"layout");
 redirect(path+"?"+new URLSearchParams({ok:"ofx",baixados:String(result.matched),pendentes:String(result.pending),duplicados:String(result.duplicates)}));
}
