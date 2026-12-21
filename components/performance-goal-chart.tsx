"use client";
import {useState} from "react";
import {attainment,money,monthLabel,percentLabel} from "@/lib/commercial-performance-model";
import styles from "./commercial-performance.module.css";

type Point={month:string;actual:number;target?:number};
export function PerformanceGoalChart({label,points}:{label:string;points:Point[]}){
  const [active,setActive]=useState(points.length-1);
  const min=Math.min(0,...points.map(p=>p.actual)),max=Math.max(1,...points.flatMap(p=>[p.actual,p.target??0]));
  const x=(i:number)=>8+84*i/Math.max(1,points.length-1),y=(v:number)=>90-80*(v-min)/(max-min);
  // Hit areas end at the midpoint between neighbours even over a full year.
  const edge = (i:number) => i === 0 ? 0 : i === points.length ? 100 : (x(i-1)+x(i))/2;
  const line=points.map((p,i)=>x(i)+","+y(p.actual)).join(" ");
  const selected=points[active]??points[points.length-1];
  const pct=attainment(selected.actual,selected.target);
  const remaining=pct===null?null:Math.max(0,100-pct);
  return <article className={styles.panel}>
    <h3>{label}</h3>
    <div className={styles.legend}><span><i className={styles.actualDot}/>Realizado</span><span><i className={styles.targetDot}/>Meta mensal</span></div>
    <div className={styles.chart}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[10,30,50,70,90].map(level=><line key={level} x1="0" x2="100" y1={level} y2={level} stroke="currentColor" opacity=".13" vectorEffect="non-scaling-stroke"/>)}
        <line x1="0" x2="100" y1={y(0)} y2={y(0)} stroke="currentColor" opacity=".25" vectorEffect="non-scaling-stroke"/>
        <polyline points={line} fill="none" stroke="var(--performance-actual)" strokeWidth="2.4" vectorEffect="non-scaling-stroke"/>
        {points.slice(1).map((p,index)=>p.target!==undefined&&points[index].target!==undefined?<line key={p.month} x1={x(index)} y1={y(points[index].target!)} x2={x(index+1)} y2={y(p.target)} stroke="var(--performance-target)" strokeDasharray="6 4" strokeWidth="2" vectorEffect="non-scaling-stroke"/>:null)}
      </svg>
      {points.map((p,i)=><div key={p.month}>
        <span aria-hidden="true" className={styles.pointActual} style={{left:x(i)+"%",top:y(p.actual)+"%"}}/>
        {p.target!==undefined&&<span aria-hidden="true" className={styles.pointTarget} style={{left:x(i)+"%",top:y(p.target)+"%"}}/>}
        <button type="button" className={styles.chartHit} style={{left:edge(i)+"%",width:(edge(i+1)-edge(i))+"%"}} aria-label={monthLabel(p.month)+": realizado "+money(p.actual)+", meta "+(p.target===undefined?"não definida":money(p.target))+", atingimento "+percentLabel(attainment(p.actual,p.target))} aria-pressed={active===i}
          onMouseEnter={()=>setActive(i)} onFocus={()=>setActive(i)} onClick={()=>setActive(i)}/>
      </div>)}
    </div>
    <div className={styles.monthLabels}>{points.map((p,i)=><span key={p.month} style={{left:x(i)+"%"}}>{points.length>5?Number(p.month.slice(5)):monthLabel(p.month)}</span>)}</div>
    <div className={styles.chartTooltip} role="status">
      <strong>{monthLabel(selected.month)}</strong><span>Realizado: <b>{money(selected.actual)}</b></span>
      <span>Meta: <b>{selected.target===undefined?"Não definida":money(selected.target)}</b></span>
      <span>Atingido: <b>{percentLabel(pct)}</b></span><span>Falta: <b>{percentLabel(remaining)}</b></span>
    </div>
    <div className="table-wrap"><table className={styles.chartTable}><thead><tr><th>Mês</th><th>Meta</th><th>Realizado</th><th>Atingido</th></tr></thead><tbody>
      {points.map(p=><tr key={p.month}><td>{monthLabel(p.month)}</td><td>{p.target===undefined?"—":money(p.target)}</td><td>{money(p.actual)}</td><td>{percentLabel(attainment(p.actual,p.target))}</td></tr>)}
    </tbody></table></div>
  </article>;
}
