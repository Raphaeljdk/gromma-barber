import {loadFiscalReport,fiscalColumns,fiscalRows} from "@/lib/accounting-fiscal-reports";
import {FinanceReportLinks} from "./finance-report-links";
import {money} from "@/lib/accounting-kardex";
import styles from "./accounting-views.module.css";
export async function FiscalAccountingReport({tenantCode,shopId,from,to,direction}:{tenantCode:string;shopId:string;from:string;to:string;direction:"entrada"|"saida"}){
 const path="/erp/"+encodeURIComponent(tenantCode);
 const valid=from<=to;
 const result=valid?await loadFiscalReport(shopId,from,to,direction):null;
 const rows=result?fiscalRows(result):[];
 const xml=path+"/financeiro-gromma-nf/exportar?"+new URLSearchParams({tipo:direction,de:from,ate:to});
 return <>
 <form className={styles.filters} method="get" action={path+"/financeiro-relatorio-"+direction}><label>De<input name="kInicio" type="date" className="input" defaultValue={from} required/></label><label>Até<input name="kFim" type="date" className="input" defaultValue={to} required/></label><button className="btn">Filtrar</button></form>
 {!valid&&<p className={styles.warning}>Período inválido.</p>}
 {result&&!result.configured&&<p className={styles.warning}>Configure o CNPJ da empresa ou filial.</p>}
 {result?.truncated&&<p className={styles.warning}>Reduza o período para totais completos.</p>}
 {result&&<><div className={styles.metrics}><div className={styles.metric}><span>Notas fiscais</span><strong>{rows.length}</strong></div><div className={styles.metric}><span>Valor total das notas</span><strong>{money(Math.round(result.rows.reduce((n,r)=>n+r.amount,0)*100))}</strong></div></div>
 <FinanceReportLinks tenantCode={tenantCode} view={direction} from={from} to={to}/><div><a className="btn secondary" href={xml}>Exportar XMLs fiscais originais (ZIP)</a></div>
 <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{fiscalColumns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.slice(0,250).map(r=><tr key={r[2]}>{r.map((v,i)=><td key={i}>{v||"—"}</td>)}</tr>)}{!rows.length&&<tr><td colSpan={6} className={styles.empty}>Nenhuma NF-e arquivada no período.</td></tr>}</tbody></table></div>
 <p className={styles.hint}>Somente XMLs originais de NF-e modelo 55 com protocolo informado no arquivo e CNPJ correspondente. Sem consulta à SEFAZ. Não inclui movimentos de estoque sem nota fiscal. Exibe até 250 registros; exportação respeita o período completo dentro do limite.</p></>}
 </>;
}
