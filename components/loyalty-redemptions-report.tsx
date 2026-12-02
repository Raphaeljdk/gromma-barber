import Link from "next/link";
import {prisma} from "@/lib/prisma";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import styles from "./loyalty-points-manager.module.css";
type Query=Record<string,string|string[]|undefined>;
export async function LoyaltyRedemptionsReport({tenantCode,shopId,ws,activeCustomerIds,query}:{tenantCode:string;shopId:string;ws:ErpWorkspace;activeCustomerIds:string[];query:Query}){
 const get=(key:string)=>typeof query[key]==="string"?(query[key] as string).trim().slice(0,100):"";
 const tab=get("vista")==="resgatados"?"resgatados":"disponiveis";
 const search=get("q"),from=get("de"),to=get("ate");
 const dateOk=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 const invalid=Boolean((from&&!dateOk(from))||(to&&!dateOk(to))||(from&&to&&from>to));
 const base="/erp/"+encodeURIComponent(tenantCode)+"/assinaturas-resgate-pontos";
 const ids=[...new Set([...activeCustomerIds,...ws.loyaltyRedemptions.map(r=>r.customerId)])];
 const customers=await prisma.customer.findMany({where:{barberShopId:shopId,id:{in:ids}},select:{id:true,name:true,phone:true,active:true},orderBy:{name:"asc"}});
 const active=new Set(activeCustomerIds),customerMap=new Map(customers.map(c=>[c.id,c]));
 const balances=new Map<string,number>(),last=new Map<string,string>();
 for(const move of ws.loyaltyMovements){balances.set(move.customerId,(balances.get(move.customerId)??0)+move.delta);if(move.createdAt>(last.get(move.customerId)??""))last.set(move.customerId,move.createdAt);}
 const plans=new Map(ws.clubPlans.map(p=>[p.id,p.name]));
 const memberPlans=new Map(ws.clubMembers.filter(m=>m.status==="ACTIVE").map(m=>[m.customerId,plans.get(m.planId)??"—"]));
 const eligible=customers.filter(c=>c.active&&active.has(c.id)&&(balances.get(c.id)??0)>0);
 const available=eligible.filter(c=>!search||(c.name+" "+(c.phone??"")).toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
 const fulfilled=ws.loyaltyRedemptions.filter(r=>r.status==="FULFILLED");
 const records=invalid?[]:fulfilled.filter(r=>{
  const date=r.fulfilledAt?new Date(r.fulfilledAt):null;
  const day=date&&Number.isFinite(date.getTime())?new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(date):"";
  return (!from||day>=from)&&(!to||day<=to)&&(!search||((customerMap.get(r.customerId)?.name??"")+" "+r.rewardName).toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
 }).sort((a,b)=>b.fulfilledAt.localeCompare(a.fulfilledAt));
 const dateLabel=(s:string)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—";
 const pageRaw=Number(get("pagina")),page=Number.isSafeInteger(pageRaw)&&pageRaw>0?Math.min(pageRaw,10000):1;
 const total=tab==="disponiveis"?available.length:records.length;
 const href=(vista:string,p=1)=>base+"?"+new URLSearchParams({vista,q:search,de:from,ate:to,pagina:String(p)});
 return <section className={styles.wrap}>
  <header><div className="eyebrow">Relatórios / Assinaturas</div><h2>Resgate de pontos</h2><p>Consulte quem possui pontos disponíveis e quem já concluiu um resgate. Esta tela não altera saldos.</p></header>
  <div className={styles.metrics+" gromma-kpis"}>
   <div><span>Assinantes com pontos</span><strong>{eligible.length}</strong></div>
   <div><span>Pontos disponíveis</span><strong>{eligible.reduce((sum,c)=>sum+(balances.get(c.id)??0),0).toLocaleString("pt-BR")}</strong></div>
   <div><span>Clientes que resgataram</span><strong>{new Set(fulfilled.map(r=>r.customerId)).size}</strong></div>
   <div><span>Pontos já resgatados</span><strong>{fulfilled.reduce((sum,r)=>sum+r.points,0).toLocaleString("pt-BR")}</strong></div>
  </div>
  <section className={styles.panel}>
   <nav className={styles.actions} aria-label="Situação dos pontos">
    <Link className={"btn "+(tab==="disponiveis"?"":"secondary")} aria-current={tab==="disponiveis"?"page":undefined} href={href("disponiveis")}>Pontos a resgatar</Link>
    <Link className={"btn "+(tab==="resgatados"?"":"secondary")} aria-current={tab==="resgatados"?"page":undefined} href={href("resgatados")}>Pontos já resgatados</Link>
   </nav>
   <form method="get" action={base} className="erp-quick-form">
    <input type="hidden" name="vista" value={tab}/>
    <label><span className="label">Buscar cliente{tab==="resgatados"?" ou recompensa":""}</span><input className="input" name="q" defaultValue={search}/></label>
    {tab==="resgatados"&&<div className="grid grid-2"><label><span className="label">Resgates de</span><input className="input" type="date" name="de" defaultValue={from}/></label><label><span className="label">Até</span><input className="input" type="date" name="ate" defaultValue={to}/></label></div>}
    <button type="submit" className="btn secondary">Buscar</button>
   </form>
   {tab==="disponiveis"?<>
    <h3>Assinantes com saldo disponível</h3><p>Saldo atual após créditos, resgates reservados e estornos. A disponibilidade de prêmios depende do custo em pontos.</p>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Cliente</th><th>Plano</th><th>Saldo de pontos</th><th>Recompensas disponíveis</th><th>Última movimentação</th></tr></thead><tbody>
    {available.slice((page-1)*25,page*25).map(c=><tr key={c.id}><td><strong>{c.name}</strong><div className="small muted">{c.phone??"—"}</div></td><td>{memberPlans.get(c.id)??"—"}</td><td><strong>{(balances.get(c.id)??0).toLocaleString("pt-BR")}</strong></td><td>{ws.loyaltyRewards.filter(r=>r.active&&r.points<=(balances.get(c.id)??0)).map(r=>r.name).join(", ")||"Ainda sem recompensa elegível"}</td><td>{dateLabel(last.get(c.id)??"")}</td></tr>)}
    {!available.length&&<tr><td colSpan={5}>Nenhum assinante com pontos disponíveis.</td></tr>}</tbody></table></div>
   </>:<>
    <h3>Resgates concluídos</h3><p>Somente recompensas entregues. Solicitações pendentes e canceladas não entram nos totais de resgates concluídos.</p>
    {invalid&&<p className="notice error-notice">Informe um período válido.</p>}
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Cliente</th><th>Recompensa</th><th>Pontos resgatados</th><th>Data do resgate</th><th>Situação</th></tr></thead><tbody>
    {records.slice((page-1)*25,page*25).map(r=><tr key={r.id}><td><strong>{customerMap.get(r.customerId)?.name??"Cliente indisponível"}</strong></td><td>{r.rewardName}</td><td>{r.points.toLocaleString("pt-BR")}</td><td>{dateLabel(r.fulfilledAt)}</td><td><span className="badge approved">Concluído</span></td></tr>)}
    {!records.length&&<tr><td colSpan={5}>Nenhum resgate concluído no filtro.</td></tr>}</tbody></table></div>
   </>}
   {total>25&&<nav className="cash-history-pagination">{page>1&&<Link href={href(tab,page-1)}>Anterior</Link>}<span>Página {page} de {Math.ceil(total/25)}</span>{page*25<total&&<Link href={href(tab,page+1)}>Próxima</Link>}</nav>}
  </section>
 </section>;
}
