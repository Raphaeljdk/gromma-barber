import Link from "next/link";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {loadProfessionalReport} from "@/lib/professional-reports";
import {dayKey} from "@/lib/customer-reports-model";
import styles from "./customer-reports.module.css";
type Query=Record<string,string|string[]|undefined>;
export async function ProfessionalReports({view,shopId,tenantCode,workspace,query}:{view:string;shopId:string;tenantCode:string;workspace:ErpWorkspace;query:Query}){
 const r=await loadProfessionalReport(shopId,workspace,view,query),f=r.f,base="/erp/"+encodeURIComponent(tenantCode)+"/"+view;
 const params={de:f.from,ate:f.to,filial:f.unit,profissional:f.professional,categoria:f.category};
 const today=dayKey(new Date()),now=new Date(today+"T12:00:00Z"),shift=(n:number)=>new Date(now.getTime()+n*86400000).toISOString().slice(0,10),monday=-((now.getUTCDay()+6)%7);
 const prev=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,10),prevEnd=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)).toISOString().slice(0,10);
 const presets=[["Mês passado",prev,prevEnd],["Mês atual",today.slice(0,8)+"01",today],["Últimos 30 dias",shift(-29),today],["Semana passada",shift(monday-7),shift(monday-1)],["Semana atual",shift(monday),today]];
 const raw=Number(typeof query.pagina==="string"?query.pagina:"1"),size=50,count=Math.max(1,Math.ceil(r.rows.length/size)),page=Math.max(1,Math.min(count,Number.isSafeInteger(raw)?raw:1));
 const select=(name:string,label:string,value:string,choices:{id:string;name:string}[],empty="Todos")=><label>{label}<select className="select" name={name} defaultValue={value}><option value="">{empty}</option>{choices.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>;
 return <section className={styles.wrap}>
 <header><div className="eyebrow">Relatórios / Profissionais</div><h2>{r.title}</h2><p className="muted">Resultados por profissional, unidade e período.</p></header>
 <div className={styles.metrics+" gromma-kpis"}>{r.metrics.map(m=><article key={m.label}><span>{m.label}</span><strong>{m.value}</strong></article>)}</div>
 <form method="get" action={base} className={styles.panel}><h3>Filtros</h3><div className={styles.filters}>
 <label>De<input className="input" type="date" name="de" defaultValue={f.from} required/></label><label>Até<input className="input" type="date" name="ate" defaultValue={f.to} required/></label>
 {select("filial","Unidade",f.unit,r.units,"Todas")}{select("profissional","Profissional",f.professional,r.users)}
 {select("categoria","Categoria",f.category,r.categories.map(c=>({id:c,name:c})),"Todas")}
 <button className="btn" type="submit">Filtrar</button></div><nav className={styles.actions}>{presets.map(([name,de,ate])=><Link key={name} className="btn secondary" href={base+"?"+new URLSearchParams({...params,de,ate})}>{name}</Link>)}</nav></form>
 {r.error?<p className="notice error-notice">{r.error}</p>:<>
 <article className={styles.panel}><div className={styles.heading}><div><h3>Resultados</h3><p className="muted small">{r.rows.length} registros</p></div><a className="btn secondary" href={"/api/erp/"+encodeURIComponent(tenantCode)+"/professional-reports?"+new URLSearchParams({...params,view})}>Exportar CSV</a></div>
 <div className="table-wrap"><table className={styles.table}><thead><tr>{r.columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{r.rows.slice((page-1)*size,page*size).map(row=><tr key={row.id}>{row.cells.map((c,i)=><td key={i}>{c}</td>)}</tr>)}{!r.rows.length&&<tr><td colSpan={r.columns.length}>Nenhum resultado no período.</td></tr>}</tbody>{r.totals.length>0&&<tfoot><tr>{r.totals.map((c,i)=><td key={i}><strong>{c}</strong></td>)}</tr></tfoot>}</table></div>
 {count>1&&<nav className={styles.actions}>{page>1&&<Link href={base+"?"+new URLSearchParams({...params,pagina:String(page-1)})}>Anterior</Link>}<span>Página {page} de {count}</span>{page<count&&<Link href={base+"?"+new URLSearchParams({...params,pagina:String(page+1)})}>Próxima</Link>}</nav>}</article>
 <div className={styles.notes}>{r.notes.map(n=><p key={n}>{n}</p>)}</div></>}
 </section>;
}
