import styles from "./wlg-fiscal.module.css";
import {clubIntegrationConfig} from "@/lib/club-integration-config";
import {loadSubscriptionInvoices} from "@/lib/club-invoices";
import {attachSubscriptionNfse} from "@/app/erp/[tenant]/club-invoice-actions";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {brl} from "@/lib/plans";
import {prisma} from "@/lib/prisma";
const date=(d:Date|null)=>d?d.toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—";
export async function SubscriptionFiscalCenter({tenantCode,shopId,ws,canAttach,query,restrictedUnit}:{tenantCode:string;shopId:string;ws:ErpWorkspace;canAttach:boolean;query:Record<string,string|string[]|undefined>;restrictedUnit?:string|null}){
 const configured=clubIntegrationConfig()?.units.filter(u=>u.tenant===tenantCode.toUpperCase()&&(!restrictedUnit||u.unitId===restrictedUnit))??[];
 const {rows:allRows,truncated}=await loadSubscriptionInvoices(shopId,ws);
 const rows=restrictedUnit?allRows.filter(r=>r.entry.unitId===restrictedUnit):allRows;
 const customerIds=[...new Set(rows.map(r=>r.charge.customerId))];
 const customers=customerIds.length?await prisma.customer.findMany({where:{barberShopId:shopId,id:{in:customerIds}},select:{id:true,name:true,cpf:true}}):[];
 const names=new Map(customers.map(c=>[c.id,c]));
 const pending=rows.filter(r=>r.entry.status==="PAID"&&!r.note),reported=rows.filter(r=>r.entry.status==="PENDING"&&r.paymentReported);
 return <section id="assinaturas-fiscais" className={"card "+styles.legacy} style={{padding:16,margin:"12px 0",display:"grid",gap:12}}>
 <div className="section-head"><div><h3>NFS-e de assinaturas</h3><p className="small muted">A fila de conferência é atualizada automaticamente com as baixas financeiras das assinaturas. A competência fiscal e o momento de emissão devem ser definidos pela contabilidade.</p></div><a href="https://www.nfse.gov.br/EmissorNacional" target="_blank" rel="noopener noreferrer" className="btn secondary">Portal do Contribuinte</a></div>
 <div className="grid grid-2"><article className="card"><span>Pagas, sem nota vinculada</span><h3>{pending.length}</h3></article><article className="card"><span>Pagamentos informados pelo cliente</span><h3>{reported.length}</h3></article></div>
 {query.nfseOk&&<p className="notice success" role="status">Documento vinculado à fatura e disponibilizado ao cliente.</p>}{query.nfseErro&&<p className="notice error-notice" role="alert">Não foi possível vincular o PDF. Confira a fatura, permissões, formato e duplicidade.</p>}
 <div className="card" style={{padding:12}}><strong>Integrações de assinatura</strong><p className="small muted">Gateway: {configured.some(u=>u.payments)?"Configuração recebida — validação no processamento":"Aguardando configuração"} · NFS-e: {configured.some(u=>u.fiscal)?"Configuração recebida — validação no processamento":"Aguardando configuração"}</p><small>Sem configuração, não há transmissão externa. O fluxo manual permanece disponível até iniciar uma emissão automática.</small></div>
 <div className="table-wrap"><table><thead><tr><th>Cliente</th><th>Plano / competência</th><th>Valor</th><th>Pagamento</th><th>Fiscal</th></tr></thead><tbody>
 {[...rows].filter(r=>r.entry.status!=="CANCELED").sort((a,b)=>Number(b.entry.status==="PAID"&&!b.note)-Number(a.entry.status==="PAID"&&!a.note)).map(({entry,charge,note,paymentReported,fiscalRequested})=>{const c=names.get(charge.customerId);return <tr key={entry.id}><td><strong>{c?.name??"Cliente"}</strong>{!c?.cpf&&<small> · CPF não cadastrado</small>}</td><td>{charge.planName}<small> · {date(entry.dueDate)}</small></td><td>{brl(Number(entry.amount))}</td><td>{entry.status==="PAID"?"Pago":paymentReported?"Informado — conferir extrato":"Em aberto"}</td><td>{note?<strong>NFS-e vinculada nº {note.number}</strong>:fiscalRequested?<strong>Emissão em processamento — conferir autorizador</strong>:canAttach?<details><summary>Vincular NFS-e emitida</summary><form action={attachSubscriptionNfse} className="erp-compact-form"><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="entryId" value={entry.id}/><label>Número<input className="input" name="number" required maxLength={40}/></label><label>Chave nacional (se disponível)<input className="input" name="verificationKey" maxLength={50} pattern="[0-9]{50}"/></label><label>PDF original (até 600 KB)<input type="file" name="nfsePdf" accept=".pdf,application/pdf" required/></label><label><input type="checkbox" name="verified" required/> Conferi a autorização e os dados do tomador, competência e valor no portal oficial.</label><button className="btn">Disponibilizar ao cliente</button></form></details>:entry.status==="PAID"?"Aguardando emissão":"Sem documento"}</td></tr>})}
 {!rows.length&&<tr><td colSpan={5}>Nenhuma fatura de assinatura.</td></tr>}</tbody></table></div>{truncated&&<p className="small muted">Exibindo até 1.000 faturas mais recentes.</p>}
 </section>;
}
