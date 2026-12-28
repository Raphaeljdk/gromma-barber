import Link from "next/link";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {loadManagementFinanceReport} from "@/lib/management-finance-report";
import styles from "./management-finance-report.module.css";
import {FinanceCategoryFilter} from "./finance-category-filter";
import {ExpenseTrendDashboard} from "./expense-trend-dashboard";
type Query=Record<string,string|string[]|undefined>;
export async function ManagementFinanceReport({view,shopId,tenantCode,workspace,query}:{view:string;shopId:string;tenantCode:string;workspace:ErpWorkspace;query:Query}){
 const r=await loadManagementFinanceReport(shopId,workspace,view,query),f=r.filters,base="/erp/"+encodeURIComponent(tenantCode)+"/"+view;
 const params={de:f.from,ate:f.to,filial:f.unit,profissional:f.professional,categoria:f.category,item:f.item,cliente:f.customer};
 const itemView=view==="rel-fin-vendas-lucro"||view==="rel-fin-movimentacoes";
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),now=new Date(today+"T12:00:00Z"),shift=(days:number)=>new Date(now.getTime()+days*86400000).toISOString().slice(0,10),monday=-((now.getUTCDay()+6)%7);
 const prev=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,10),prevEnd=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)).toISOString().slice(0,10);
 const presets=[["Mês passado",prev,prevEnd],["Mês atual",today.slice(0,8)+"01",today],["Últimos 30 dias",shift(-29),today],["Semana passada",shift(monday-7),shift(monday-1)],["Semana atual",shift(monday),today]];
 const page=Math.max(1,Math.min(10000,Math.floor(Number(typeof query.pagina==="string"?query.pagina:"1")||1))),size=50;
 const link=(p:number)=>base+"?"+new URLSearchParams({...params,pagina:String(p)});
 const bars=(title:string,data:{name:string;amount:number}[])=><article className={styles.panel}><h3>{title}</h3>{data.length?data.map((x,i)=><div className={styles.barRow} key={x.name+i}><span>{x.name}</span><strong>{(x.amount/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</strong><div className={styles.track}><div style={{background:x.amount<0||view==="rel-fin-saidas"||view==="rel-fin-estornos"?"#b53e45":"#18794e",width:Math.abs(x.amount)/Math.max(1,...data.map(y=>Math.abs(y.amount)))*100+"%"}}/></div></div>):<p className="muted">Sem movimentações no período.</p>}</article>;
 return <section className={styles.wrap}>
  <header><div className="eyebrow">Relatórios / Financeiro</div><h2>{r.title}</h2><p className="muted">Acompanhe os registros financeiros por período e estabelecimento.</p></header>
  {!r.error&&<div className={styles.metrics+" gromma-kpis"}>{r.metrics.map(m=><article key={m.label} data-finance-tone={view==="rel-fin-estornos"||view==="rel-fin-saidas"?"out":/estorn|saídas|despesas|comiss|taxas|custos|reversões/i.test(m.label)&&!/receita após/i.test(m.label)?"out":/faturamento|receita|vendas|recebidas/i.test(m.label)?"in":/resultado|lucro|margem/i.test(m.label)&&m.value!=="Não informado"?(m.value.includes("-")?"out":"in"):undefined}><span>{m.label}</span><strong>{m.value}</strong>{m.note&&<small>{m.note}</small>}</article>)}</div>}
  <form method="get" action={base} className={styles.panel}><h3>Filtros</h3><div className={styles.filters}>
   <label>De<input className="input" type="date" name="de" defaultValue={f.from} required/></label><label>Até<input className="input" type="date" name="ate" defaultValue={f.to} required/></label>
   <label>Filial<select className="select" name="filial" defaultValue={f.unit}><option value="">Todas</option>{r.units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
   {itemView&&<label>Profissional<select className="select" name="profissional" defaultValue={f.professional}><option value="">Todos</option>{r.users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
   {view!=="rel-fin-estornos"&&<FinanceCategoryFilter key={f.category+"|"+f.item} categories={r.categories} items={r.items} category={f.category} item={f.item} withItems={itemView}/>}
   {(itemView||view==="rel-fin-estornos")&&<label>Cliente<input className="input" name="cliente" defaultValue={f.customer} placeholder="Nome do cliente"/></label>}
   <button className="btn" type="submit">Filtrar</button>
  </div><nav className={styles.actions}>{presets.map(([name,de,ate])=><Link className="btn secondary" key={name} href={base+"?"+new URLSearchParams({...params,de,ate})}>{name}</Link>)}</nav></form>
  {r.error?<p className="notice error-notice">{r.error}</p>:<>
  
  {r.expenseTrend&&<ExpenseTrendDashboard trend={r.expenseTrend} rows={r.expenseRows} columns={r.expenseColumns}
   page={Math.max(1,Math.floor(Number(typeof query.expPagina==="string"?query.expPagina:"1")||1))} expanded={query.expDetalhar==="1"}
   link={p=>base+"?"+new URLSearchParams({...params,pagina:String(page),expPagina:String(p),expDetalhar:"1"})}
   exportUrl={"/api/erp/"+encodeURIComponent(tenantCode)+"/management-finance?"+new URLSearchParams({...params,view,tipo:"despesas"})}/>}
  <div className={styles.charts}>{r.groups.length>0&&bars("Por categoria",r.groups)}{bars("Por filial",r.byUnit)}{itemView&&bars(f.professional?"Profissional selecionado":"Por profissional",r.byProfessional)}</div>
  <article className={styles.panel}><div className={styles.heading}><div><h3>Resultados</h3><p className="muted small">{r.rows.length} registros</p></div><a className="btn secondary" href={"/api/erp/"+encodeURIComponent(tenantCode)+"/management-finance?"+new URLSearchParams({...params,view})}>Exportar CSV</a></div>
   <div className="table-wrap"><table className={styles.table}><thead><tr>{r.columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{r.rows.slice((page-1)*size,page*size).map(row=><tr key={row.id}>{row.cells.map((c,i)=><td key={i}>{c}</td>)}</tr>)}{!r.rows.length&&<tr><td colSpan={r.columns.length}>Nenhum registro encontrado.</td></tr>}</tbody></table></div>
   {r.rows.length>size&&<nav className={styles.actions}>{page>1&&<Link href={link(page-1)}>Anterior</Link>}<span>Página {page} de {Math.ceil(r.rows.length/size)}</span>{page*size<r.rows.length&&<Link href={link(page+1)}>Próxima</Link>}</nav>}
  </article><div className={styles.notes}>{r.notes.map(note=><p key={note}>{note}</p>)}</div></>}
 </section>;
}
