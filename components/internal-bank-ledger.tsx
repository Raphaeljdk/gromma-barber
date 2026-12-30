import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {brl} from "@/lib/plans";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {ledgerTotals} from "@/lib/internal-bank-ledger";
import {recordInternalBankTransfer,reconcileInternalBankEntry} from "@/app/erp/[tenant]/financial-setup-actions";
export async function InternalBankLedger({shopId,tenantCode,workspace,units,bankOwner}:{shopId:string;tenantCode:string;workspace:ErpWorkspace;units:{id:string;name:string}[];bankOwner:boolean}){
  const [entries,records]=await Promise.all([
    prisma.financialEntry.findMany({where:{barberShopId:shopId,status:"PAID"},select:{id:true,unitId:true,type:true,status:true,amount:true,description:true},orderBy:{paidAt:"desc"},take:10001}),
    prisma.centralItem.findMany({where:{shop:shopId,kind:"internalBankTransfer"},select:{data:true,id:true,created:true},orderBy:{created:"desc"},take:10001}),
  ]);
  if(entries.length>10000||records.length>10000)return <p role="alert">Volume acima do limite de consulta. Nenhum saldo parcial foi exibido.</p>;
  const transfers=records.flatMap(r=>{try{const data=JSON.parse(r.data);return [{...data,id:r.id,date:r.created} as {from:string;to:string;cents:number;reference:string;id:string;date:Date}];}catch{return [];}});
  const {balances,unassigned}=ledgerTotals(workspace,entries.map(e=>({...e,amount:Number(e.amount)})),transfers);
  const active=workspace.financialBankAccounts.filter(a=>a.active&&units.some(u=>u.id===a.unitId));
  const label=(id:string)=>{const a=workspace.financialBankAccounts.find(a=>a.id===id);return a?a.name+" · "+(units.find(u=>u.id===a.unitId)?.name??"Unidade arquivada"):"Conta histórica";};
  const pending=entries.filter(e=>!workspace.financialEntryMetadata[e.id]?.bankAccountId&&active.some(a=>a.unitId===e.unitId));
  return <article className="card">
    <h3>Saldos registrados no ERP</h3>
    <p className="small muted">Entradas e saídas baixadas vinculadas a cada conta, mais transferências internas registradas. Valores brutos; não incluem saldo inicial, extrato real ou taxas não lançadas.</p>
    <div className="table-wrap"><table><thead><tr><th>Conta / filial</th><th>Saldo movimentado</th></tr></thead><tbody>{workspace.financialBankAccounts.map(a=><tr key={a.id}><td>{label(a.id)}{!a.active?" (inativa)":""}</td><td>{brl((balances.get(a.id)??0)/100)}</td></tr>)}</tbody></table></div>
    <p>Movimento líquido sem conta atribuída: <strong>{brl(unassigned/100)}</strong></p>
    {bankOwner&&active.length>1&&<details><summary>Registrar transferência já realizada</summary><form action={recordInternalBankTransfer} className="erp-quick-form">
      <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="transferKey" value={randomUUID()}/>
      {(["from","to"] as const).map((key,i)=><label key={key}>{i?"Destino":"Origem"}<select className="select" name={key} defaultValue="" required><option value="" disabled>Selecionar</option>{active.map(a=><option key={a.id} value={a.id}>{label(a.id)}</option>)}</select></label>)}
      <label>Valor<input className="input" name="amount" type="number" step=".01" min=".01" max="99999999" required/></label>
      <label>Comprovante ou referência<input className="input" name="reference" required minLength={5} maxLength={160}/></label>
      <label><input type="checkbox" name="confirmed" value="1" required/> Confirmo que a transferência ocorreu fora do ERP. Não movimenta dinheiro.</label><button className="btn">Registrar transferência</button>
    </form></details>}
    {transfers.length>0&&<details><summary>Histórico de transferências ({transfers.length})</summary><div className="table-wrap"><table><thead><tr><th>Data</th><th>Origem</th><th>Destino</th><th>Valor</th><th>Referência</th></tr></thead><tbody>{transfers.slice(0,50).map(t=><tr key={t.id}><td>{t.date.toLocaleDateString("pt-BR")}</td><td>{label(t.from)}</td><td>{label(t.to)}</td><td>{brl(t.cents/100)}</td><td>{t.reference}</td></tr>)}</tbody></table></div></details>}
    {bankOwner&&pending.length>0&&<details><summary>Conciliar lançamentos baixados sem conta ({pending.length})</summary><p className="small muted">Confira o comprovante e vincule o lançamento à conta da mesma filial. Não altera valor, data ou status.</p>{pending.slice(0,50).map(e=><form key={e.id} action={reconcileInternalBankEntry} className="erp-quick-form">
      <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="entryId" value={e.id}/><strong>{e.description} · {brl(Number(e.amount))}</strong>
      <select className="select" name="bankAccountId" required defaultValue=""><option value="" disabled>Selecionar conta</option>{active.filter(a=>a.unitId===e.unitId).map(a=><option key={a.id} value={a.id}>{label(a.id)}</option>)}</select>
      <input className="input" name="reference" placeholder="Comprovante ou referência" minLength={5} maxLength={160} required/>
      <label><input type="checkbox" name="confirmed" value="1" required/> Conferido no comprovante</label><button className="btn secondary">Vincular</button>
    </form>)}</details>}
  </article>;
}
