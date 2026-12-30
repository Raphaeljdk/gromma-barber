import Link from "next/link";
import {reconcileCnab} from "@/app/erp/[tenant]/cnab-actions";
import {cnabReference} from "@/lib/bank-cnab";
import {reconcileOfx} from "@/app/erp/[tenant]/bank-reconcile-actions";
import {FinanceReportLinks} from "./finance-report-links";
import {CheckCircle2, Plus} from "lucide-react";
import {prisma} from "@/lib/prisma";
import {markFinancialPaid} from "@/app/erp/[tenant]/actions";
import {brl} from "@/lib/plans";
import {entryBankAccount,entryPaymentMethod,matchesReceiptFilters} from "@/lib/internal-bank-ledger";
import {PAYMENT_LABELS,PAYMENT_METHODS,type PaymentMethod} from "@/lib/checkout";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import styles from "./financial-account-overview.module.css";

type Props={
  tenantCode:string; shopId:string;
  view:"financeiro-contas-pagar"|"financeiro-contas-receber";
  units:{id:string;name:string}[];
  query:Record<string,string|string[]|undefined>;isOwner:boolean;workspace:ErpWorkspace;
};
const validDate=(input:string)=>/^\d{4}-\d{2}-\d{2}$/.test(input)&&
  !Number.isNaN(new Date(input+"T12:00:00-03:00").getTime())&&
  new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(input+"T12:00:00-03:00"))===input;
const dateText=(date:Date|null)=>date?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo"}).format(date):"—";
const sum=(rows:{amount:number}[])=>Math.round(rows.reduce((total,row)=>total+Math.round(row.amount*100),0))/100;

export async function FinancialAccountOverview({tenantCode,shopId,view,units,query,isOwner,workspace}:Props){
  const param=(key:string)=>typeof query[key]==="string"?query[key] as string:"";
  const nowKey=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const first=validDate(param("accInicio"))?param("accInicio"):nowKey.slice(0,8)+"01";
  const last=validDate(param("accFim"))?param("accFim"):nowKey;
  const filial=units.some(unit=>unit.id===param("accFilial"))?param("accFilial"):"";
  const invalid=first>last;
  const tab=param("accTab")==="taxas"?"taxas":"movimentacoes";
  const rawPage=Number(param("accPage"));
  const page=Number.isSafeInteger(rawPage)&&rawPage>0?rawPage:1;
  const payable=view==="financeiro-contas-pagar";
  const receiptDate=!payable&&param("accDate")==="paid";
  const account=param("accAccount");
  const method=param("accMethod");
  const type=payable?"PAYABLE":"RECEIVABLE";
  const from=new Date(first+"T00:00:00-03:00");
  const to=new Date(last+"T23:59:59.999-03:00");
  const entries=invalid?[]:await prisma.financialEntry.findMany({
    where:{
      barberShopId:shopId,type,
      ...(filial?{unitId:filial}:{}),
      ...(receiptDate?{status:"PAID",paidAt:{gte:from,lte:to}}:{OR:[{dueDate:{gte:from,lte:to}},{dueDate:null,createdAt:{gte:from,lte:to}}]} as const),
    },
    orderBy:receiptDate?[{paidAt:"desc"},{id:"desc"}]:[{dueDate:"desc"},{createdAt:"desc"},{id:"desc"}],
    include:{unit:{select:{name:true}}},
    take:10001,
  });
  const truncated=entries.length>10000;
  const rows=entries.slice(0,10000).filter(entry=>matchesReceiptFilters(workspace,entry,account,method)).map(entry=>{
    const meta=workspace.financialEntryMetadata[entry.id];
    const amount=Number(entry.amount);
    const fee=meta?.feeAmount??0;
    return {...entry,amount,fee,
      base:Math.max(0,Math.round((amount-fee)*100)/100),
      bankName:entryBankAccount(workspace,entry)?.name??"Sem conta",
      paymentMethod:entryPaymentMethod(workspace,entry),
      subcategory:meta?.subcategory??""};
  });
  const overdueAt=new Date(nowKey+"T00:00:00-03:00");
  const expired=rows.filter(row=>row.status==="PENDING"&&row.dueDate&&row.dueDate<overdueAt);
  const pending=rows.filter(row=>row.status==="PENDING"&&!expired.some(exp=>exp.id===row.id));
  const paid=rows.filter(row=>row.status==="PAID");
  const nonCanceled=rows.filter(row=>row.status!=="CANCELED");
  const fees=Math.round(nonCanceled.reduce((total,row)=>total+Math.round(row.fee*100),0))/100;
  const total=sum(nonCanceled);
  const base=Math.round((total-fees)*100)/100;
  const metrics=[
    {label:"Vencido",value:sum(expired),tone:"red"},
    {label:payable?"A pagar":"A receber",value:sum(pending),tone:"amber"},
    {label:payable?"Pago":"Recebido",value:sum(paid),tone:"green"},
    {label:payable?"Total a pagar":"Total a receber",value:base,tone:"blue"},
    {label:"Taxas",value:fees,tone:"purple"},
    {label:"Total com taxas",value:total,tone:"teal"},
  ];
  const list=tab==="taxas"?rows.filter(row=>row.fee>0):rows;
  const pageSize=15;
  const lastPage=Math.max(1,Math.ceil(list.length/pageSize));
  const current=Math.min(page,lastPage);
  const visible=list.slice((current-1)*pageSize,current*pageSize);
  const url="/erp/"+encodeURIComponent(tenantCode)+"/"+view;
  const link=(target:string,number:number)=>{
    const q=new URLSearchParams({accInicio:first,accFim:last,accFilial:filial,accAccount:account,accMethod:method,accDate:receiptDate?"paid":"due",accTab:target,accPage:String(number)});
    return url+"?"+q.toString();
  };
  return <div className={styles.wrapper}>
    <form className={styles.filters} method="get" action={url}>
      <div className={styles.filtersHeading}><strong>Filtros</strong><span>{receiptDate?"Recebimentos registrados pela data de baixa":"Vencimentos no período selecionado"}</span></div>
      <div className={styles.fields}>
        <label>Filial<select className="select" name="accFilial" defaultValue={filial}>
          <option value="">Todas as filiais</option>{units.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}
        </select></label>
        <label>Conta bancária<select className="select" name="accAccount" defaultValue={account}><option value="">Todas as contas</option><option value="unassigned">Sem conta vinculada</option>{workspace.financialBankAccounts.map(a=><option key={a.id} value={a.id}>{units.find(u=>u.id===a.unitId)?.name??"Unidade arquivada"} · {a.name}{!a.active?" (inativa)":""}</option>)}</select></label>
        <label>Modalidade<select className="select" name="accMethod" defaultValue={method}><option value="">Todas</option><option value="unidentified">Não identificada</option>{PAYMENT_METHODS.map(m=><option key={m} value={m}>{PAYMENT_LABELS[m]}</option>)}</select></label>
        {!payable&&<label>Período por<select className="select" name="accDate" defaultValue={receiptDate?"paid":"due"}><option value="due">Vencimento</option><option value="paid">Data do recebimento (baixa)</option></select></label>}
        <label>Data inicial<input className="input" name="accInicio" type="date" required defaultValue={first}/></label>
        <label>Data final<input className="input" name="accFim" type="date" required defaultValue={last}/></label>
        <button type="submit" className={styles.submit}><CheckCircle2 size={15}/> Filtrar</button>
      </div>
      {invalid&&<p role="alert" className={styles.warning}>A data inicial precisa ser anterior ou igual à data final.</p>}
    </form>
    <section className={styles.panel}>
      <h3>Totalizadores</h3>
      {payable&&isOwner&&<details className={styles.panel}><summary>Importar extrato bancário OFX</summary>
        <p>Baixa automática apenas para coincidência única de conta, valor, data de vencimento e descrição. Divergências ficam sem baixa. A importação não movimenta dinheiro.</p>
        <form action={reconcileOfx} style={{display:"grid",gap:10}}>
          <input type="hidden" name="tenantCode" value={tenantCode}/>
          <label>Conta bancária<select name="accountId" className="select" required defaultValue=""><option value="" disabled>Selecione a conta</option>{workspace.financialBankAccounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name} · {a.bankName}</option>)}</select></label>
          <label>Extrato OFX<input type="file" name="ofx" accept=".ofx" required/></label>
          <label><input type="checkbox" name="confirm" value="1" required/> Confirmo a baixa automática dos lançamentos com correspondência única.</label>
          <button className="btn" type="submit">Importar e conciliar OFX</button>
        </form>
      </details>}
      {param("ok")==="ofx"&&<p role="status">Baixados: {param("baixados")} · Pendentes de conferência: {param("pendentes")} · Já importados: {param("duplicados")}</p>}
      {param("erro")==="ofx"&&<p role="alert">Não foi possível conciliar. Confira o formato OFX, a conta bancária, as datas e o tamanho do arquivo.</p>}
      {!invalid&&<FinanceReportLinks tenantCode={tenantCode} view={payable?"contas-pagar":"contas-receber"} from={first} to={last} filters={{filial,conta:account,modalidade:method,data:receiptDate?"paid":"due",taxas:tab==="taxas"?"1":"0"}}/>}
      {!payable&&isOwner&&<details className={styles.panel}><summary>Importar retorno CNAB 240</summary><p>Retorno de cobrança FEBRABAN, segmentos T/U. Use a referência GROMMA como número do documento no banco. Somente liquidação integral com crédito efetivado e sem diferenças é baixada. Confirme o layout com seu banco antes de usar.</p><form action={reconcileCnab} style={{display:"grid",gap:10}}><input type="hidden" name="tenantCode" value={tenantCode}/><label>Conta bancária<select name="accountId" className="select" required defaultValue=""><option value="" disabled>Selecione a conta</option>{workspace.financialBankAccounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name} · {a.bankName}</option>)}</select></label><label>Arquivo de retorno<input type="file" name="cnab" accept=".ret,.txt,.cnab,.240,.rem" required/></label><label><input type="checkbox" name="confirm" value="1" required/> Confirmo que o arquivo é retorno oficial do banco e autorizo as baixas compatíveis.</label><button className="btn">Conciliar retorno CNAB</button></form></details>}
      {param("ok")==="cnab"&&<p role="status">Recebidos: {param("baixados")} · Divergências: {param("pendentes")} · Duplicados: {param("duplicados")} · Ocorrências não baixadas: {param("ignorados")}</p>}
      {param("erro")==="cnab"&&<p role="alert">Retorno não conciliado. Verifique o layout, conta, CNPJ e registros do banco.</p>}
      {!payable&&<p className={styles.warning}>Borderô interno: utilize a referência GROMMA no registro do título junto ao banco. Não é remessa CNAB.</p>}
      {isOwner&&<div className={styles.actions}>
        <Link className={styles.pay} href={"/erp/"+encodeURIComponent(tenantCode)+"/financeiro-criar-despesa"}><Plus size={15}/> Adicionar conta a pagar</Link>
        <Link className={styles.receive} href={"/erp/"+encodeURIComponent(tenantCode)+"/financeiro-criar-receita"}><Plus size={15}/> Adicionar conta a receber</Link>
      </div>}
      {!payable&&!truncated&&!invalid&&<div className={styles.tableScroll}><h3>Recebimentos registrados por filial</h3><table className={styles.table}><thead><tr><th>Filial</th><th>Recebido</th><th>Com conta vinculada</th><th>Sem conta vinculada</th></tr></thead><tbody>{[...new Map(paid.map(e=>[e.unitId,e.unit?.name??"Geral"])).entries()].map(([unitId,name])=>{const group=paid.filter(e=>e.unitId===unitId);const linked=group.filter(e=>entryBankAccount(workspace,e));return <tr key={unitId??"general"}><td>{name}</td><td>{brl(sum(group))}</td><td>{brl(sum(linked))}</td><td>{brl(sum(group.filter(e=>!entryBankAccount(workspace,e))))}</td></tr>;})}{!paid.length&&<tr><td colSpan={4}>Nenhum recebimento registrado para estes filtros.</td></tr>}</tbody></table></div>}
      <div className={styles.metrics+" gromma-kpis"}>{metrics.map(metric=><div key={metric.label} data-finance-tone={payable||metric.label==="Taxas"?"out":"in"} className={[styles.metric,styles[metric.tone]].join(" ")}><span>{metric.label}</span><strong>{brl(metric.value)}</strong></div>)}</div>
    </section>
    <section className={styles.panel} id="finance-listagem">
      <h3>Listagem</h3>
      <nav aria-label="Tipo de listagem" className={styles.tabs}>
        <Link scroll={false} className={tab==="movimentacoes"?styles.selected:""} aria-current={tab==="movimentacoes"?"page":undefined} href={link("movimentacoes",1)}>{payable?"Contas a pagar":"Contas a receber"}</Link>
        <Link scroll={false} className={tab==="taxas"?styles.selected:""} aria-current={tab==="taxas"?"page":undefined} href={link("taxas",1)}>Taxas</Link>
      </nav>
      {truncated&&<p className={styles.warning}>Mais de 10.000 lançamentos encontrados. Reduza o período para consultar os totais completos.</p>}
      <div className={styles.tableScroll}><table className={styles.table}>
        <thead><tr><th>Vencimento</th><th>Descrição</th><th>Categoria</th><th>Filial / Conta</th><th>Modalidade</th><th>Data da baixa</th><th>Valor</th>{tab==="taxas"&&<th>Taxa</th>}<th>Status</th><th>Ações</th></tr></thead>
        <tbody>{visible.map(entry=><tr key={entry.id}>
          <td>{dateText(entry.dueDate??entry.createdAt)}</td>
          <td><strong>{entry.description}</strong>{!payable&&<small>Referência CNAB: {cnabReference(entry.id)}</small>}{entry.subcategory&&<small>{entry.subcategory}</small>}</td>
          <td>{entry.category}</td><td>{entry.unit?.name??"Geral"}<small>{entry.bankName}</small></td><td>{PAYMENT_LABELS[entry.paymentMethod as PaymentMethod]??"Não identificada"}</td><td>{dateText(entry.paidAt)}</td><td>{brl(entry.amount)}</td>
          {tab==="taxas"&&<td>{brl(entry.fee)}</td>}
          <td>{entry.status==="PAID"?"Pago":entry.status==="PENDING"?"Pendente":"Cancelado"}</td>
          <td>{entry.status==="PENDING"&&isOwner?<details className={styles.confirm}>
            <summary>Dar baixa</summary>
            <form action={markFinancialPaid}>
              <input type="hidden" name="tenantCode" value={tenantCode}/>
              <input type="hidden" name="entryId" value={entry.id}/>
              <input type="hidden" name="returnModule" value={view}/>
              <input name="reason" className="input" minLength={5} maxLength={600} required placeholder="Comprovante ou motivo"/>
              <button className="btn secondary" type="submit">Confirmar</button>
            </form>
          </details>:"—"}</td>
        </tr>)}
        {!visible.length&&<tr><td colSpan={tab==="taxas"?10:9} className={styles.empty}>Nenhum resultado para o período selecionado.</td></tr>}
        </tbody>
      </table></div>
      {lastPage>1&&<div className={styles.pagination}>
        <span>Página {current} de {lastPage}</span>
        {current>1&&<Link scroll={false} href={link(tab,current-1)}>Anterior</Link>}
        {current<lastPage&&<Link scroll={false} href={link(tab,current+1)}>Próxima</Link>}
      </div>}
    </section>
    <p className={styles.disclaimer}>{receiptDate?"Totais por data de baixa registrada.":"Totais por vencimento no período."} A baixa no ERP não confirma crédito no banco; recebimentos em dinheiro podem ficar sem conta vinculada. Taxas são exibidas separadamente.</p>
  </div>;
}
