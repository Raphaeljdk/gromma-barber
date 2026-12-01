import {prisma} from "@/lib/prisma";
import {readWorkspace} from "@/lib/erp-workspace";
import {clubIntegrationConfig,clubIntegrationUnit} from "./club-integration-config";
import {integrationReference,querySubscriptionSettlement,issueSubscriptionDocument} from "./club-integration-bridge";
import {detailsOf} from "./inventory-notifications";
const digits=(s:string)=>s.replace(/\D/g,"");
export async function runClubIntegrations(){
 const config=clubIntegrationConfig();
 const summary={configured:!!config,settled:0,issued:0,errors:0,checked:0};
 if(!config)return summary;
 // A small bounded batch per invocation. The bridge must persist idempotency keys.
 const now=new Date(),rotation=Math.floor(now.getTime()/86400000)%Math.max(1,config.units.length);
 const units=[...config.units.slice(rotation),...config.units.slice(0,rotation)];
 for(const unit of units){
  if(summary.checked>=4)break;
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:unit.tenant},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased)continue;
  const ws=readWorkspace(shop.enabledFeatures);
  if(digits(ws.unitPolicies[unit.unitId]?.legalDocument??"")!==unit.merchantCnpj)continue;
  const branch=await prisma.barberShopUnit.findFirst({where:{id:unit.unitId,barberShopId:shop.id,active:true},select:{id:true}});
  if(!branch)continue;
  const chargeMap=new Map(ws.clubCharges.map(c=>[c.entryId,c]));
  if(!chargeMap.size)continue;
  const entries=await prisma.financialEntry.findMany({where:{barberShopId:shop.id,unitId:unit.unitId,type:"RECEIVABLE",status:{in:["PENDING","PAID"]},id:{in:[...chargeMap.keys()]}},select:{id:true,status:true,amount:true,paidAt:true},orderBy:[{dueDate:"asc"},{id:"asc"}]});
  if(!entries.length)continue;
  const audit=await prisma.adminAuditLog.findMany({where:{barberShopId:shop.id,action:{in:["CLUB_CHECKOUT_STARTED","CLUB_NFSE_ATTACHED","CLUB_INTEGRATION_ATTEMPT"]}},select:{action:true,details:true,createdAt:true},orderBy:{createdAt:"desc"}});
  const started=new Set<string>(),attached=new Set<string>(),attempts=new Map<string,number>();
  for(const log of audit){const d=detailsOf(log.details),id=String(d.entryId??"");if(log.action==="CLUB_CHECKOUT_STARTED")started.add(id);if(log.action==="CLUB_NFSE_ATTACHED")attached.add(id);if(log.action==="CLUB_INTEGRATION_ATTEMPT"){const key=id+":"+String(d.kind);if(!attempts.has(key))attempts.set(key,log.createdAt.getTime());}}
  const work=entries.flatMap(entry=>{
   const kind=entry.status==="PENDING"&&unit.payments&&started.has(entry.id)?"payment":entry.status==="PAID"&&entry.paidAt&&unit.fiscal&&!attached.has(entry.id)?"nfse":null;
   return kind?[{entry,kind,last:attempts.get(entry.id+":"+kind)??0}]:[];
  }).sort((a,b)=>a.last-b.last);
  for(const item of work){
   if(summary.checked>=4)break;
   summary.checked++;
   const {entry,kind}=item,charge=chargeMap.get(entry.id)!;
   const c={tenant:unit.tenant,unitId:unit.unitId,entryId:entry.id,merchantCnpj:unit.merchantCnpj,amountCents:Math.round(Number(entry.amount)*100)};
   if(c.amountCents<=0)continue;
   await prisma.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:"GROMMA_INTEGRATION",action:"CLUB_INTEGRATION_ATTEMPT",details:{entryId:entry.id,kind}}});
   try{
    if(kind==="payment"){
     const settlement=await querySubscriptionSettlement(c);if(!settlement)continue;
     await prisma.$transaction(async tx=>{
      const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id},select:{enabledFeatures:true,status:true,accessReleased:true}});
      const current=readWorkspace(fresh.enabledFeatures);
      if(fresh.status!=="APPROVED"||!fresh.accessReleased||digits(current.unitPolicies[unit.unitId]?.legalDocument??"")!==unit.merchantCnpj||!current.clubCharges.some(x=>x.entryId===entry.id&&x.customerId===charge.customerId))return;
      const duplicate=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CLUB_GATEWAY_SETTLED",details:{path:["transactionId"],equals:settlement.transactionId}},select:{id:true}});
      if(duplicate)return;
      const changed=await tx.financialEntry.updateMany({where:{id:entry.id,barberShopId:shop.id,unitId:unit.unitId,type:"RECEIVABLE",status:"PENDING",amount:entry.amount},data:{status:"PAID",paidAt:settlement.paidAt}});
      if(changed.count!==1)return;
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:"GROMMA_INTEGRATION",action:"CLUB_GATEWAY_SETTLED",details:{entryId:entry.id,reference:settlement.reference,transactionId:settlement.transactionId,amountCents:c.amountCents,paidAt:settlement.paidAt.toISOString()}}});
      summary.settled++;
     },{isolationLevel:"Serializable"});
    }else{
     if(!entry.paidAt)continue;
     const customer=await prisma.customer.findFirst({where:{barberShopId:shop.id,id:charge.customerId},select:{name:true,cpf:true,address:true}});
     if(!customer)continue;
     // Reserve the document before transmission; manual attachment cannot race this operation.
     const reserved=await prisma.$transaction(async tx=>{
      const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id},select:{enabledFeatures:true,status:true,accessReleased:true}});
      const current=readWorkspace(fresh.enabledFeatures);
      if(fresh.status!=="APPROVED"||!fresh.accessReleased||!clubIntegrationUnit(unit.tenant,unit.unitId,"fiscal")||digits(current.unitPolicies[unit.unitId]?.legalDocument??"")!==unit.merchantCnpj||!current.clubCharges.some(x=>x.entryId===entry.id&&x.customerId===charge.customerId))return false;
      const valid=await tx.financialEntry.findFirst({where:{id:entry.id,barberShopId:shop.id,unitId:unit.unitId,type:"RECEIVABLE",status:"PAID",amount:entry.amount,paidAt:entry.paidAt},select:{id:true}});
      if(!valid)return false;
      const logs=await tx.adminAuditLog.findMany({where:{barberShopId:shop.id,action:{in:["CLUB_NFSE_ATTACHED","CLUB_NFSE_AUTO_REQUESTED"]},details:{path:["entryId"],equals:entry.id}},select:{action:true}});
      if(logs.some(l=>l.action==="CLUB_NFSE_ATTACHED"))return false;
      if(!logs.some(l=>l.action==="CLUB_NFSE_AUTO_REQUESTED"))await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:"GROMMA_INTEGRATION",action:"CLUB_NFSE_AUTO_REQUESTED",details:{entryId:entry.id,reference:integrationReference(c,"nfse")}}});
      return true;
     },{isolationLevel:"Serializable"});
     if(!reserved)continue;
     const doc=await issueSubscriptionDocument(c,customer,{start:charge.periodStart,end:charge.periodEnd,planName:charge.planName,paidAt:entry.paidAt.toISOString()});
     if(!doc)continue;
     await prisma.$transaction(async tx=>{
      const exists=await tx.adminAuditLog.findFirst({where:{barberShopId:shop.id,action:"CLUB_NFSE_ATTACHED",OR:[{details:{path:["entryId"],equals:entry.id}},{details:{path:["verificationKey"],equals:doc.verificationKey}},{details:{path:["hash"],equals:doc.hash}}]},select:{id:true}});
      if(exists)return;
      const payload=await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:"GROMMA_INTEGRATION",action:"CLUB_NFSE_PDF",details:{entryId:entry.id,customerId:charge.customerId,pdfBase64:doc.pdfBase64}},select:{id:true}});
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:"GROMMA_INTEGRATION",action:"CLUB_NFSE_ATTACHED",details:{entryId:entry.id,customerId:charge.customerId,number:doc.number,verificationKey:doc.verificationKey,hash:doc.hash,payloadId:payload.id,reference:doc.reference}}});
      summary.issued++;
     },{isolationLevel:"Serializable"});
    }
   }catch{summary.errors++;}
  }
 }
 return summary;
}
