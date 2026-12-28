import Link from "next/link";
import {ChevronDown} from "lucide-react";
import type {expenseTrend} from "@/lib/expense-trend";
import styles from "./management-finance-report.module.css";
type Row={id:string;cells:string[]};
const brl=(c:number)=>(c/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
export function ExpenseTrendDashboard({trend,rows,columns,page,expanded,link,exportUrl}:{trend:ReturnType<typeof expenseTrend>;rows:Row[];columns:string[];page:number;expanded:boolean;link:(page:number)=>string;exportUrl:string}){
 const size=50,pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.max(1,Math.min(page,pages));
 const total=trend.groups.reduce((a,b)=>a+b.total,0);
 return <article className={styles.panel}>
  <div className={styles.heading}><div><h3>Despesas por categoria</h3><p className="muted small">Despesas pagas por data da baixa · período e filial selecionados{trend.step>1?" · intervalos de até "+trend.step+" dias":""}. O filtro de categoria de receita não afeta estas despesas.</p></div><strong>{brl(total)}</strong></div>
  {trend.groups.length?<div className={styles.expenseRail} aria-label="Gráficos de despesas por categoria" tabIndex={0}>
   {trend.groups.map(group=>{
    const low=Math.min(0,...group.values),high=Math.max(0,...group.values),range=Math.max(1,high-low);
    const x=(i:number)=>group.values.length===1?150:8+i*284/(group.values.length-1);
    const y=(v:number)=>100-(v-low)*88/range;
    return <section className={styles.expenseCard} key={group.name}>
     <h4>{group.name}</h4><strong>{brl(group.total)}</strong><small>{group.count} lançamento(s)</small>
     <svg viewBox="0 0 300 112" role="img" aria-label={"Evolução de "+group.name+"; escala de "+brl(low)+" a "+brl(high)}>
      <line x1="8" y1={y(0)} x2="292" y2={y(0)} stroke="currentColor" opacity=".23" strokeDasharray="4 4"/>
      <line x1="8" y1="12" x2="292" y2="12" stroke="currentColor" opacity=".12"/>
      <polyline points={group.values.map((v,i)=>x(i)+","+y(v)).join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
      {group.values.map((v,i)=><circle key={i} cx={x(i)} cy={y(v)} r={group.values.length>25?2:3} fill="currentColor"><title>{trend.bins[i].label}: {brl(v)}</title></circle>)}
     </svg>
     <div className={styles.expenseAxis}><span>{trend.bins[0].label.split(" – ")[0]}</span><span>{trend.bins[trend.bins.length-1].label.split(" – ").at(-1)}</span></div>
     <small>Escala: {brl(low)} a {brl(high)}</small>
    </section>
   })}
  </div>:<p className="muted">Nenhuma despesa paga neste período.</p>}
  <details className={styles.expenseDetails} open={expanded||page>1?true:undefined}>
   <summary><span>Detalhar</span><ChevronDown size={18} aria-hidden="true"/></summary>
   <div className={styles.expenseBody}>
    <div className={styles.heading}><h3>Resumo por categoria</h3><a className="btn secondary" href={exportUrl}>Exportar despesas CSV</a></div>
    <div className="table-wrap"><table className={styles.table}><thead><tr><th>Categoria</th><th>Lançamentos</th><th>Total pago</th><th>Participação</th></tr></thead><tbody>
     {trend.groups.map(g=><tr key={g.name}><td>{g.name}</td><td>{g.count}</td><td>{brl(g.total)}</td><td>{total?(100*g.total/total).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—"}</td></tr>)}
     <tr><th>Total</th><td>{rows.length}</td><td>{brl(total)}</td><td>{total?"100%":"—"}</td></tr>
    </tbody></table></div>
    <h3>Lançamentos de despesas</h3>
    <div className="table-wrap"><table className={styles.table}><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.slice((current-1)*size,current*size).map(row=><tr key={row.id}>{row.cells.map((c,i)=><td key={i}>{c}</td>)}</tr>)}{!rows.length&&<tr><td colSpan={columns.length}>Nenhum lançamento encontrado.</td></tr>}</tbody></table></div>
    {pages>1&&<nav className={styles.actions}>{current>1&&<Link href={link(current-1)}>Anterior</Link>}<span>Página {current} de {pages}</span>{current<pages&&<Link href={link(current+1)}>Próxima</Link>}</nav>}
   </div>
  </details>
 </article>;
}
