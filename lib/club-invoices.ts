import type {ErpWorkspace} from "@/lib/erp-workspace";
import {prisma} from "@/lib/prisma";
import {detailsOf} from "@/lib/inventory-notifications";
export function subscriptionAccount(ws:ErpWorkspace,entry:{id:string;unitId:string|null}){
 // Respect explicit bank assignment; otherwise require a verified, unambiguous unit account.
 const requested=ws.financialEntryMetadata[entry.id]?.bankAccountId|| (entry.unitId?(ws.unitPolicies[entry.unitId]?.internalReceivingAccounts?.PIX??ws.unitPolicies[entry.unitId]?.verifiedBankAccountId):"");
 const eligible=ws.financialBankAccounts.filter(a=>a.active&&!!a.verifiedAt&&!!a.verificationReference&&entry.unitId!==null&&a.unitId===entry.unitId&&a.pixType==="CNPJ"&&a.pixKey.replace(/\D/g,"")===a.ownerCnpj.replace(/\D/g,"")&&/^\d{14}$/.test(a.ownerCnpj.replace(/\D/g,"")));
 if(requested)return eligible.find(a=>a.id===requested)??null;
 return eligible.length===1?eligible[0]:null;
}
export async function loadSubscriptionInvoices(shopId:string,ws:ErpWorkspace,customerId?:string){
 const charges=ws.clubCharges.filter(c=>!customerId||c.customerId===customerId);
 const map=new Map(charges.map(c=>[c.entryId,c]));
 if(!map.size)return {rows:[],truncated:false};
 const entries=await prisma.financialEntry.findMany({where:{barberShopId:shopId,type:"RECEIVABLE",id:{in:[...map.keys()]}},orderBy:[{dueDate:"desc"},{id:"desc"}],take:1001});
 const ids=entries.slice(0,1000).map(e=>e.id);
 const logs=ids.length?await prisma.adminAuditLog.findMany({where:{barberShopId:shopId,action:{in:["CLUB_NFSE_ATTACHED","CLUB_CUSTOMER_PAYMENT_REPORTED","CLUB_CHECKOUT_STARTED","CLUB_NFSE_AUTO_REQUESTED"]},OR:ids.map(id=>({details:{path:["entryId"],equals:id}}))},select:{id:true,action:true,details:true,createdAt:true},orderBy:{createdAt:"desc"}}):[];
 const notes=new Map<string,{id:string;number:string;verificationKey:string}>();
 const reports=new Set<string>(),checkouts=new Set<string>(),fiscalRequests=new Set<string>();
 for(const log of logs){const d=detailsOf(log.details),id=String(d.entryId??"");if(log.action==="CLUB_CUSTOMER_PAYMENT_REPORTED")reports.add(id);else if(log.action==="CLUB_CHECKOUT_STARTED")checkouts.add(id);else if(log.action==="CLUB_NFSE_AUTO_REQUESTED")fiscalRequests.add(id);else if(!notes.has(id))notes.set(id,{id:log.id,number:String(d.number??""),verificationKey:String(d.verificationKey??"")});}
 return {rows:entries.slice(0,1000).map(entry=>({entry,charge:map.get(entry.id)!,note:notes.get(entry.id)??null,paymentReported:reports.has(entry.id),checkoutStarted:checkouts.has(entry.id),fiscalRequested:fiscalRequests.has(entry.id)})),truncated:entries.length>1000};
}
