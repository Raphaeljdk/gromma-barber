import Link from "next/link";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {loadCustomerReport} from "@/lib/customer-reports";
import {APPOINTMENT_LABELS,dayKey} from "@/lib/customer-reports-model";
import styles from "./customer-reports.module.css";
type Query=Record<string,string|string[]|undefined>;
export async function CustomerReports({view,shopId,tenantCode,workspace,query,canAudit}:{view:string;shopId:string;tenantCode:string;workspace:ErpWorkspace;query:Query;canAudit:boolean}){
 const r=await loadCustomerReport(shopId,workspace,view,query),f=r.f,base="/erp/"+encodeURIComponent(tenantCode)+"/"+view;
 const simple=view==="relatorios-clientes-novos",frequency=view==="rel-cli-frequencia",appointments=view==="rel-cli-agendamento",products=view==="rel-cli-vendas-produtos",services=view==="rel-cli-servicos",periodServices=view==="rel-cli-periodo";
 const params={de:f.from,ate:f.to,filial:f.unit,profissional:f.professional,plano:f.plan,clube:f.club,status:f.status,origem:f.source,clienteStatus:f.customerStatus,item:f.item,inativos:f.inactive?"1":""};
 const today=dayKey(new Date()),now=new Date(today+"T12:00:00Z"),shift=(n:number)=>new Date(now.getTime()+n*86400000).toISOString().slice(0,10),monday=-((now.getUTCDay()+6)%7);
 const prev=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,10),prevEnd=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)).toISOString().slice(0,10);
 const presets=[["Mês passado",prev,prevEnd],["Mês atual",today.slice(0,8)+"01",today],["Últimos 30 dias",shift(-29),today],["Semana passada",shift(monday-7),shift(monday-1)],["Semana atual",shift(monday),today]];
 const raw=Number(typeof query.pagina==="string"?query.pagina:"1"),size=50,page=Math.max(1,Math.min(Math.max(1,Math.ceil(r.rows.length/size)),Number.isSafeInteger(raw)?raw:1));
 const groups=periodServices?["Com clube","Sem clube"]:[""];
 const select=(name:string,label:string,value:string,choices:{id:string;name:string}[],empty="Todos")=><label>{label}<select className="select" name={name} defaultValue={value}><option value="">{empty}</option>{choices.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>;
 return <section className={styles.wrap}>
  <header><div className="eyebrow">Relatórios / Clientes</div><h2>{r.title}</h2><p className="muted">Indicadores e histórico do período selecionado.</p></header>
  <div className={styles.metrics}>{r.metrics.map(m=><article key={m.label}><span>{m.label}</span><strong>{m.value}</strong></article>)}</div>
  <form method="get" action={base} className={styles.panel}><h3>Filtros</h3><div className={styles.filters}>
   <label>De<input className="input" type="date" name="de" defaultValue={f.from} required/></label><label>Até<input className="input" type="date" name="ate" defaultValue={f.to} required/></label>
   {!simple&&select("filial","Filial",f.unit,r.units,"Todas")}
   {!simple&&select("profissional","Profissional",f.professional,r.users)}
   {frequency&&select("plano","Plano",f.plan,r.plans)}
   {(frequency||services)&&select("clube","Possui clube",f.club,[{id:"sim",name:"Sim"},{id:"nao",name:"Não"}])}
   {appointments&&<>{select("status","Status do agendamento",f.status,Object.entries(APPOINTMENT_LABELS).map(([id,name])=>({id,name})))}{select("clienteStatus","Status do cliente",f.customerStatus,[{id:"ativo",name:"Ativo"},{id:"inativo",name:"Inativo"}])}{select("origem","Origem do agendamento",f.source,r.sources)}</>}
   {(products||services||periodServices)&&select("item",products?"Produto":"Serviço",f.item,r.items)}
   {!simple&&<label className={styles.check}><input type="checkbox" name="inativos" value="1" defaultChecked={f.inactive}/> Mostrar registros inativos</label>}
   <button className="btn" type="submit">Filtrar</button>
  </div><nav className={styles.actions}>{presets.map(([name,de,ate])=><Link className="btn secondary" key={name} href={base+"?"+new URLSearchParams({...params,de,ate})}>{name}</Link>)}</nav></form>
  {r.error?<p className="notice error-notice">{r.error}</p>:<>
   <article className={styles.panel}><div className={styles.heading}><div><h3>Resultados</h3><p className="muted small">{r.rows.length} registros</p></div><a className="btn secondary" href={"/api/erp/"+encodeURIComponent(tenantCode)+"/customer-reports?"+new URLSearchParams({...params,view})}>Exportar CSV</a></div>
   {groups.map(group=>{const list=periodServices?r.rows.filter(row=>row.group===group):r.rows.slice((page-1)*size,page*size);const groupPage=periodServices?Math.max(1,Math.min(Math.ceil(list.length/size)||1,Number.isSafeInteger(raw)?raw:1)):page;const shown=periodServices?list.slice((groupPage-1)*size,groupPage*size):list;return <section key={group}>{group&&<h3 className={styles.group}>{group} · {list.length}</h3>}<div className="table-wrap"><table className={styles.table}><thead><tr>{r.columns.map(c=><th key={c}>{c}</th>)}{appointments&&canAudit&&<th>Auditoria</th>}</tr></thead><tbody>{shown.map(row=><tr key={row.id}>{row.cells.map((cell,i)=><td key={i}>{cell}</td>)}{appointments&&canAudit&&<td><Link href={"/erp/"+encodeURIComponent(tenantCode)+"/auditoria-agendamentos?"+new URLSearchParams({de:f.from,ate:f.to,registro:row.auditId??""})}>Histórico</Link></td>}</tr>)}{!shown.length&&<tr><td colSpan={r.columns.length+(appointments&&canAudit?1:0)}>Nenhum registro encontrado.</td></tr>}</tbody>{r.totals.length>0&&<tfoot><tr>{r.totals.map((c,i)=><td key={i}><strong>{c}</strong></td>)}</tr></tfoot>}</table></div></section>})}
   {r.rows.length>size&&<nav className={styles.actions}>{page>1&&<Link href={base+"?"+new URLSearchParams({...params,pagina:String(page-1)})}>Anterior</Link>}<span>Página {page} de {Math.ceil((periodServices?Math.max(...groups.map(g=>r.rows.filter(x=>x.group===g).length)):r.rows.length)/size)||1}</span>{page*size<(periodServices?Math.max(...groups.map(g=>r.rows.filter(x=>x.group===g).length)):r.rows.length)&&<Link href={base+"?"+new URLSearchParams({...params,pagina:String(page+1)})}>Próxima</Link>}</nav>}
   </article><div className={styles.notes}>{r.notes.map(n=><p key={n}>{n}</p>)}</div>
  </>}
 </section>;
}
