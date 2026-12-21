import {SalesPlot, PlotContext} from "./plot-context";
import Link from "next/link";
import {prisma} from "@/lib/prisma";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {loadCommercialPerformance} from "@/lib/commercial-performance";
import {GOAL_METRICS,attainment,isMonth,money,monthLabel,monthOf,percentLabel,quantity,readGoalBook,type CommercialSeries,type Goals,type GoalBook,type SaleKind} from "@/lib/commercial-performance-model";
import {savePerformanceGoals} from "@/app/erp/[tenant]/performance-actions";
import {DeferredGoal as PerformanceGoalChart} from "./plot-context";
import Form from "next/form";
import {monthlyChange} from "@/lib/commercial-performance-model";
import styles from "./commercial-performance.module.css";

type Query=Record<string,string|string[]|undefined>;
type Person={id:string;name:string;active:boolean;unitId:string|null};
type Unit={id:string;name:string};
const read=(query:Query,key:string)=>{const v=query[key];return (Array.isArray(v)?v[0]:v)?.trim()??""};
const categoryLabel:Record<SaleKind,string>={walkIn:"Serviços avulsos",extra:"Serviços extras",product:"Produtos",subscription:"Assinaturas"};

function SalesHistory({series,months,shop=false,startDay,endDay}:{series:CommercialSeries;months:string[];shop?:boolean;startDay:string;endDay:string}){
  const comparison = months.map((month, i) => {
    if (!i) return "—";
    const previous = months[i-1];
    const change = monthlyChange(series.months[month].revenue, series.months[previous].revenue);
    if (change === null) return "Sem base";
    const last = new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5)), 0)).toISOString().slice(0,10);
    const partial = startDay > previous + "-01" || endDay < last || month === monthOf(new Date());
    return (change > 0 ? "+" : "") + percentLabel(change) + (partial ? " · parcial" : "");
  });
  const rows:{label:string;cells:string[]}[]=[
    {label:"Faturamento total",cells:months.map(m=>money(series.months[m].revenue))},
    {label:"Variação mensal do faturamento",cells:comparison},
    {label:"Venda de serviços (total)",cells:months.map(m=>money(series.months[m].services)+" · "+quantity(series.months[m].serviceCount)+" un.")},
    {label:"Serviços avulsos",cells:months.map(m=>money(series.months[m].walkIn)+" · "+quantity(series.months[m].walkInCount)+" un.")},
    {label:"Serviços extras",cells:months.map(m=>money(series.months[m].extras)+" · "+quantity(series.months[m].extraCount)+" un.")},
    {label:shop?"Faturamento de assinaturas":"Assinaturas vendidas (1ª cobrança)",cells:months.map(m=>money(series.months[m].subscription))},
    {label:shop?"Percentual destinado ao pote":"Percentual individual do pote",cells:months.map(m=>percentLabel(series.pot[m]?.percent??null))},
    {label:shop?"Valor do pote":"Participação no pote (R$)",cells:months.map(m=>series.pot[m]?money(series.pot[m].cents):"—")},
    {label:"Vendas de produtos",cells:months.map(m=>money(series.months[m].products)+" · "+quantity(series.months[m].productCount)+" un.")},
    {label:"Vendas para assinantes",cells:months.map(m=>money(series.months[m].subscriberSales))},
  ];
  return <>
    <SalesPlot months={months} rows={[{id:"single",name:shop?"Barbearia":"Profissional",series}]}/>
    <div className="table-wrap"><table className={styles.history}><thead><tr><th>Indicador</th>{months.map(m=><th key={m}>{monthLabel(m)}{m===monthOf(new Date())&&<small>Atual</small>}</th>)}</tr></thead><tbody>
      {rows.map((row,i)=><tr key={row.label} className={i===0?styles.totalRow:undefined}><th scope="row">{row.label}</th>{row.cells.map((v,index)=><td key={months[index]}>{v}</td>)}</tr>)}
    </tbody></table></div>
    <details className={styles.category}><summary>Detalhamento por categoria de vendas</summary>
      <SalesPlot categories months={months} rows={[{id:"categories",name:"Categorias",series}]}/>
      <div className="table-wrap"><table className={styles.history}><thead><tr><th>Categoria</th>{months.map(m=><th key={m}>{monthLabel(m)}</th>)}</tr></thead><tbody>
      {series.categories.map(c=><tr key={c.kind+c.name}><th scope="row">{categoryLabel[c.kind]} · {c.name}</th>{months.map(m=><td key={m}>{money(c.months[m].cents)} · {quantity(c.months[m].quantity)} un.</td>)}</tr>)}
      {!series.categories.length&&<tr><td colSpan={months.length+1}>Nenhuma venda registrada. Confira o período e a filial.</td></tr>}</tbody></table></div>
    </details>
  </>;
}

function CurrentGoals({series,month,goals}:{series:CommercialSeries;month:string;goals:Goals}){
  return <div className={styles.cards}>{GOAL_METRICS.map(({key,label})=>{
    const actual=series.months[month][key],target=goals[key],pct=attainment(actual,target);
    return <article className={styles.metric} key={key}><span>{label}</span><strong>{money(actual)}</strong>
      {target!==undefined&&<small>Faltam {money(Math.max(0,target-actual))}</small>}<small>Meta: {target===undefined?"Não definida":money(target)}</small>
      {pct!==null?<><progress max={100} value={Math.max(0,Math.min(100,pct))} aria-label={label+" — "+percentLabel(pct)}/><b>{percentLabel(pct)} atingido</b></>:<small>{target===0?"Meta zero — sem percentual":"Aguardando meta"}</small>}
    </article>;
  })}</div>;
}
function ResultCharts({series,months,book,professionalId}:{series:CommercialSeries;months:string[];book:GoalBook;professionalId?:string}){
  const goal=(month:string)=>professionalId?book[month]?.professionals?.[professionalId]??{}:book[month]?.shop??{};
  const current=months[months.length-1];
  return <>
    <CurrentGoals series={series} month={current} goals={goal(current)}/>
    <div className={styles.charts}>{GOAL_METRICS.map(({key,label})=><PerformanceGoalChart key={key+months.join()} label={label}
      points={months.map(month=>({month,actual:series.months[month][key],target:goal(month)[key]}))}/>)}</div>
  </>;
}

function GoalEditor({tenantCode,view,month,people,professional,book,query}:{tenantCode:string;view:string;month:string;people:Person[];professional?:Person;book:GoalBook;query:Query}){
  const shop=view==="meta-barbearia";
  const href="/erp/"+encodeURIComponent(tenantCode)+"/performance";
  const saved=shop?book[month]?.shop:professional?book[month]?.professionals?.[professional.id]:undefined;
  return <article className={styles.panel}>
    <div className={styles.heading}><div><h3>{shop?"Meta da barbearia":"Meta por profissional"}</h3><p className="muted small">Defina metas mensais da empresa ou de cada profissional em reais.</p></div><span className="badge">{monthLabel(month)}</span></div>
    <Form action={href} scroll={false} className={styles.filters}><input type="hidden" name="view" value={view}/>
      <label>Mês de referência<input className="input" name="month" type="month" min="2000-01" max="2099-12" defaultValue={month} required/></label>
      {!shop&&<label>Profissional<select className="select" name="profissional" defaultValue={professional?.id??""} required><option value="">Todos os profissionais</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <button className="btn secondary" type="submit">Carregar metas</button>
    </Form>
    {read(query,"ok")==="meta"&&<p role="status" className="notice">Metas salvas.</p>}
    {read(query,"erro")==="meta"&&<p role="alert" className="notice error-notice">Não foi possível salvar as metas. Confira os valores e as permissões, e tente novamente.</p>}
    {!shop&&!professional?<p className="muted">Selecione um profissional ativo para configurar a meta.</p>:<form action={savePerformanceGoals} className={styles.editor}>
      <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="month" value={month}/><input type="hidden" name="scope" value={shop?"shop":"professional"}/>
      {professional&&!shop&&<input type="hidden" name="professional" value={professional.id}/>}
      <div className={styles.cards}>{GOAL_METRICS.map(({key,label})=><label className={styles.goalInput} key={key}>{label}<span>R$ <input aria-label={label} className="input" type="number" inputMode="decimal" name={key} min="0" max="1000000000" step="0.01" placeholder="Sem meta" defaultValue={saved?.[key]===undefined?"":(saved[key]!/100).toFixed(2)}/></span></label>)}</div>
      <p className="muted small">Deixe campos vazios onde ainda não exista meta. Metas individuais são visíveis somente à gestão e ao respectivo profissional. A meta geral é privada da gestão.</p>
      <div><button className="btn" type="submit">Salvar metas de {monthLabel(month)}</button></div>
    </form>}
  </article>;
}

export async function CommercialPerformanceDashboard({restrictedUnit,owner,shopId,tenantCode,query,workspace,features,units,canManageGoals}:{restrictedUnit?:string|null;owner:string;shopId:string;tenantCode:string;query:Query;workspace:ErpWorkspace;features:unknown;units:Unit[];canManageGoals:boolean}){
  const path="/erp/"+encodeURIComponent(tenantCode)+"/performance";
  const requested=read(query,"view");
  const view=canManageGoals&&["meta-profissional","meta-barbearia","resultado","comparativos"].includes(requested)?requested:"historico";
  const tabs=[["historico","Performance"],...(canManageGoals?[["meta-profissional","Meta por profissional"],["meta-barbearia","Meta da barbearia"],["resultado","Resultado"],["comparativos","Comparativos"]]:[]),["agenda","Agenda"]];
  const current=monthOf(new Date()),requestedMonth=read(query,"month"),month=isMonth(requestedMonth)?requestedMonth:current;
  const goals=canManageGoals?readGoalBook(features):{};
  const requestedProfessional=read(query,"profissional");
  const unitRaw=read(query,"filial"),unit=restrictedUnit||(units.some(u=>u.id===unitRaw)?unitRaw:"");
  const link=(tab:string)=>path+"?"+new URLSearchParams({view:tab,...(tab==="historico"&&unit?{filial:unit}:{})});
  let content:React.ReactNode;
  if(view==="meta-profissional"||view==="meta-barbearia"){
    if(restrictedUnit&&view==="meta-barbearia")return <section><Link href={path}>Performance</Link><p>A edição da meta global exige acesso a todas as filiais.</p></section>;
    const people=view==="meta-profissional"?await prisma.shopUser.findMany({where:{barberShopId:shopId,...(restrictedUnit?{unitId:restrictedUnit}:{}),active:true,role:{in:["BARBER","OWNER","MANAGER"]}},select:{id:true,name:true,active:true,unitId:true},orderBy:{name:"asc"}}):[];
    const professional=people.find(p=>p.id===requestedProfessional)??people[0];
    content=<GoalEditor tenantCode={tenantCode} view={view} month={month} people={people} professional={professional} book={goals} query={query}/>;
  }else{
    const report=await loadCommercialPerformance(shopId,workspace,unit||undefined,undefined,new Date(),read(query,"inicio"),read(query,"fim")).catch(()=>null);
    if(!report)return <section className={styles.wrap}><div className={styles.heading}><h2>Desempenho da barbearia</h2><Link className="btn secondary" href={path+"?view=agenda"}>Agenda</Link></div><p role="alert" className="notice error-notice">Não foi possível consultar as vendas. Confira as datas (até 12 meses, sem datas futuras) e tente novamente.</p>{canManageGoals&&<Link className="btn secondary" href={link("meta-profissional")}>Metas</Link>}</section>;
    if(restrictedUnit)report.professionals=report.professionals.filter(person=>!person.unitId||person.unitId===restrictedUnit);
    const scope=read(query,"escopo")==="profissional"?"profissional":"barbearia";
    const professional=report.professionals.find(p=>p.id===requestedProfessional);
    const selectedSeries=scope==="profissional"?professional?.series:report.shop;
    const branches=restrictedUnit?[]:units.filter(u=>u.id!==unit&&[query.comparar].flat().includes(u.id));
    const extra=branches.length&&unit?await Promise.all(branches.map(async u=>({unit:u,report:await loadCommercialPerformance(shopId,workspace,u.id,undefined,new Date(),read(query,"inicio"),read(query,"fim"))}))):[];
    const comparisons=unit&&report.shop?[{id:unit,name:units.find(u=>u.id===unit)!.name,series:report.shop},...extra.flatMap(e=>e.report.shop&&!e.report.error?[{id:e.unit.id,name:e.unit.name,series:e.report.shop}]:[])]:[];
    const filters=<Form action={path} scroll={false} className={styles.filters}>
      <input type="hidden" name="view" value={view}/>
      <label>Filial<select className="select" name="filial" defaultValue={unit}>{!restrictedUnit&&<option value="">Todas as filiais</option>}{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      {units.length>1&&<details><summary>Comparar com a filial selecionada</summary>{units.map(u=><label key={u.id}><input type="checkbox" name="comparar" value={u.id} defaultChecked={branches.includes(u)}/>{u.name}</label>)}</details>}
      <label>Início<input className="input" type="date" required name="inicio" max={new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date())} defaultValue={report.startDay}/></label>
      <label>Fim<input className="input" type="date" required name="fim" max={new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date())} defaultValue={report.endDay}/></label>
      <button className="btn">Filtrar</button><small>Até 12 meses · metas mensais integrais. O pote reflete o período filtrado.</small>
    </Form>;
    content=report.error?<p role="alert" className="notice error-notice">{report.error}</p>:view==="comparativos"?<article className={styles.panel}><h3>Comparativos</h3><SalesPlot compare goals={unit?undefined:goals} rows={report.professionals} months={report.months}/></article>:view==="resultado"?<>
      <article className={styles.panel}><Form action={path} scroll={false} className={styles.filters}>
        <input type="hidden" name="view" value="resultado"/>{["filial","inicio","fim","comparar"].flatMap(k=>[query[k]].flat().map(v=><input key={k+v} type="hidden" name={k} value={v}/>))}
        <label>Resultado de<select name="escopo" className="select" defaultValue={scope}><option value="barbearia">Barbearia</option><option value="profissional">Profissional</option></select></label>
        <label>Profissional<select name="profissional" className="select" defaultValue={professional?.id??""}><option value="">Todos os profissionais</option>{report.professionals.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
        <button className="btn" type="submit">Consultar</button>
      </Form><p className="muted small">Comparação da meta mensal com a receita registrada. Passe o cursor ou toque em cada mês para ver o atingimento.</p></article>
      {unit&&<p>As metas são globais. O realizado mostra apenas a contribuição da filial selecionada.</p>}
      {scope==="profissional"&&!professional?report.professionals.map(p=><article key={p.id}><h3>{p.name}</h3><ResultCharts series={p.series} months={report.months} book={goals} professionalId={p.id}/></article>):selectedSeries?<><h3>{scope==="profissional"?professional?.name:"Resultado geral da barbearia"}</h3>
      <ResultCharts series={selectedSeries} months={report.months} book={goals} professionalId={scope==="profissional"?professional?.id:undefined}/></>:<p className="muted">Nenhum profissional disponível.</p>}
    </>:<>
      {report.shop&&<article className={styles.panel}><h3>Performance da barbearia</h3><SalesHistory startDay={report.startDay} endDay={report.endDay} series={report.shop} months={report.months} shop/></article>}
      <article className={styles.panel}><div className={styles.heading}><h3>Performance por profissional</h3><span className="muted small">{report.professionals.length} profissionais</span></div>
        {report.professionals.length>0&&<SalesPlot months={report.months} rows={report.professionals}/>}
        {report.professionals.map(p=><details className={styles.person} key={p.id} open={report.professionals.length===1}>
          <summary><span>{p.name}{!p.active&&<small> · Inativo</small>}</span><strong>{money(p.series.months[report.months[report.months.length-1]].revenue)}</strong></summary>
          <div className={styles.personBody}><SalesHistory startDay={report.startDay} endDay={report.endDay} series={p.series} months={report.months}/></div>
        </details>)}
        {!report.professionals.length&&<p className="muted">Nenhum profissional encontrado. Confira a filial selecionada.</p>}
      </article>
      <p className="muted small">Faturamento comercial: comandas fechadas com recebimento confirmado, após descontos, mais assinaturas pagas deduzidos estornos. O profissional recebe a atribuição da primeira cobrança quando o vendedor está registrado; renovações ficam na barbearia. O pote é calculado separadamente pelo ERP. Vendas para assinantes são produtos e serviços recebidos de clientes com ciclo pago vigente no fechamento (sem incluir mensalidades). Serviços extras são itens distintos do serviço principal do agendamento; valores de categoria usam o cadastro atual. {report.omitted>0&&report.omitted+" comanda(s) sem recibo conciliável excluída(s). "}{report.unknownCharges>0&&report.unknownCharges+" cobrança(s) sem vínculo de assinatura excluída(s). "}{report.unassigned>0&&"Valores sem vendedor/profissional identificado e renovações integram somente o consolidado."}</p>
    </>;
    content=<>{filters}{extra.some(e=>e.report.error)?<p role="alert">Comparação indisponível para o período.</p>:!report.error&&comparisons.length>1&&<SalesPlot compare branches rows={comparisons} months={report.months}/>}{content}</>;
  }
  return <section className={styles.wrap} aria-label="Performance comercial">
    <div className={styles.heading}><div><h2>Desempenho da barbearia</h2><p className="muted small">Selecione até 12 meses para análise.</p></div>{canManageGoals&&<Link className="btn" href={link("meta-profissional")}>Metas</Link>}</div>
    <nav className={styles.tabs} aria-label="Navegação de performance">{tabs.map(([key,label])=><Link key={key} className={view===key?styles.activeTab:styles.tab} aria-current={view===key?"page":undefined} href={link(key)}>{label}</Link>)}</nav>
    <PlotContext owner={shopId+"."+owner}>{content}</PlotContext>
  </section>;
}

export async function PersonalPerformance({shopId,professionalId,workspace,features}:{shopId:string;professionalId:string;workspace:ErpWorkspace;features:unknown}){
  const report=await loadCommercialPerformance(shopId,workspace,undefined,professionalId).catch(()=>null);
  if(!report||report.error)return <section className={styles.wrap} id="minhas-metas"><h2>Minhas metas e resultados</h2><p className="notice error-notice">Não foi possível consultar o histórico neste momento.</p></section>;
  const own=report.professionals.find(p=>p.id===professionalId);
  if(!own)return null;
  // Never pass general shop goals or any other professional's goals to rendering or client components.
  const all=readGoalBook(features);
  const ownBook:GoalBook=Object.fromEntries(report.months.map(month=>[month,{professionals:{[professionalId]:all[month]?.professionals?.[professionalId]??{}}}]));
  return <section className={styles.wrap} id="minhas-metas" aria-label="Minha performance e metas">
    <div className={styles.heading}><div><h2>Minha performance e metas</h2><p className="muted small">Seus valores, metas mensais e participação no pote.</p></div></div>
    <article className={styles.panel}><SalesHistory startDay={report.startDay} endDay={report.endDay} series={own.series} months={report.months}/></article>
    <ResultCharts series={own.series} months={report.months} book={ownBook} professionalId={professionalId}/>
  </section>;
}
