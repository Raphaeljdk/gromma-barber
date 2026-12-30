import type {ErpWorkspace} from "./erp-workspace";
export function receivingAccount(ws:ErpWorkspace,unitId:string|null,method:string){
  if(!unitId||!["PIX","DEBIT","CREDIT","TRANSFER"].includes(method))return undefined;
  const policy=ws.unitPolicies[unitId];
  const configured=policy?.internalReceivingAccounts?.[method];
  const id=configured===undefined?policy?.verifiedBankAccountId:configured;
  return id?ws.financialBankAccounts.find(a=>a.id===id&&a.active&&a.unitId===unitId):undefined;
}
export function ledgerTotals(ws:ErpWorkspace, entries:{id:string;unitId:string|null;type:string;status:string;amount:number}[], transfers:{from:string;to:string;cents:number}[]){
  const balances=new Map(ws.financialBankAccounts.map(a=>[a.id,0]));
  let unassigned=0;
  for(const e of entries){
    if(e.status!=="PAID")continue;
    const amount=Math.round(e.amount*100)*(e.type==="PAYABLE"?-1:1);
    const account=ws.financialBankAccounts.find(a=>a.id===ws.financialEntryMetadata[e.id]?.bankAccountId&&a.unitId===e.unitId);
    if(account)balances.set(account.id,(balances.get(account.id)??0)+amount);
    else unassigned+=amount;
  }
  for(const t of transfers){
    if(t.from===t.to||!balances.has(t.from)||!balances.has(t.to)||!Number.isSafeInteger(t.cents)||t.cents<=0)continue;
    balances.set(t.from,balances.get(t.from)!-t.cents);
    balances.set(t.to,balances.get(t.to)!+t.cents);
  }
  return {balances,unassigned};
}
