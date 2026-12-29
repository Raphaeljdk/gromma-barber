import Link from "next/link";
import { Building2, CircleDollarSign, CreditCard, Wallet, ArrowUpRight } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isPendingGrommaContract } from "@/lib/contract-status";
import { StatusBadge } from "@/components/status-badge";

export const dynamic = "force-dynamic";
const currency = new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"});
const dateFormat = new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo"});
export default async function CeoFinancePage(){
  await requireAdmin();
  const shops = await prisma.barberShop.findMany({
    where:{isDemo:false},
    orderBy:{createdAt:"desc"},
    select:{id:true,tradeName:true,ownerName:true,email:true,status:true,tenantCode:true,
      activePlan:true,requestedPlan:true,enabledFeatures:true,
      _count:{select:{units:true}},
      subscriptions:{orderBy:{createdAt:"desc"},take:1,select:{status:true,plan:true,monthlyAmount:true,nextBillingAt:true}}}
  });
  const rows=shops.map(shop=>({...shop,subscription:shop.subscriptions[0],pending:isPendingGrommaContract(shop.enabledFeatures)}));
  const active=rows.filter(row=>!row.pending&&row.subscription?.status==="ACTIVE"&&Number(row.subscription.monthlyAmount)>0);
  const mrr=active.reduce((sum,row)=>sum+Math.round(Number(row.subscription!.monthlyAmount)*100),0)/100;
  const plans=["ESSENTIAL","PRO"] as const;
  return <section className="admin-executive-page">
    <div className="page-head executive-page-head"><div><h2>Dashboard CEO</h2><p className="small">Assinaturas contratadas da Gromma Barber e acompanhamento financeiro da plataforma.</p></div>
      <Link href="/admin/barbearias" className="btn secondary"><Building2 size={16}/> Todas as barbearias</Link></div>
    <div className="executive-kpi-grid">
      <article className="executive-kpi executive-kpi-featured"><div className="executive-kpi-icon"><Wallet size={19}/></div><div className="executive-kpi-copy"><span>Recebimentos confirmados</span><strong>Sem dados</strong><small>Não há confirmação de pagamentos registrada</small></div></article>
      <article className="executive-kpi"><div className="executive-kpi-icon"><CircleDollarSign size={19}/></div><div className="executive-kpi-copy"><span>Recorrência mensal contratada</span><strong>{currency.format(mrr)}</strong><small>Valor previsto, não recebido</small></div></article>
      <article className="executive-kpi"><div className="executive-kpi-icon"><CreditCard size={19}/></div><div className="executive-kpi-copy"><span>Contratos ativos remunerados</span><strong>{active.length}</strong><small>Assinaturas com mensalidade cadastrada</small></div></article>
      <article className="executive-kpi"><div className="executive-kpi-icon"><Building2 size={19}/></div><div className="executive-kpi-copy"><span>Barbearias cadastradas</span><strong>{rows.length}</strong><small>Ambientes de teste excluídos</small></div></article>
    </div>
    <div className="executive-dashboard-grid">
      <article className="card executive-panel"><div className="executive-panel-head"><h3>Recorrência por plano</h3><CreditCard size={18}/></div><div className="plan-distribution">
        {plans.map(plan=>{const matching=active.filter(row=>row.subscription!.plan===plan);const amount=matching.reduce((sum,row)=>sum+Math.round(Number(row.subscription!.monthlyAmount)*100),0)/100;
          return <div className={"plan-distribution-row "+(plan==="PRO"?"pro":"")} key={plan}><div><strong>{plan==="PRO"?"Pro":"Essencial"}</strong><span>{matching.length} contratos · {currency.format(amount)}</span></div><div className="plan-distribution-track"><span style={{width:mrr?100*amount/mrr+"%":"0%"}}/></div></div>})}
      </div></article>
      <article className="card executive-panel"><div className="executive-panel-head"><h3>Receita efetivamente recebida</h3><Wallet size={18}/></div><p>A integração de pagamentos da plataforma ainda não fornece registros de liquidação. Não é possível apurar o total recebido ou o histórico mensal neste momento.</p><p className="small muted">Este dashboard é consultivo. Nenhuma mensalidade é marcada como paga automaticamente ou manualmente aqui.</p></article>
    </div>
    <div className="tenant-management-head"><div><h3>Contratos por barbearia</h3><p className="small">Última assinatura cadastrada de cada empresa.</p></div></div>
    <div className="table-wrap executive-tenant-table-wrap"><table className="tenant-table executive-tenant-table"><thead><tr><th>Barbearia</th><th>Unidades</th><th>Plano</th><th>Assinatura</th><th>Mensalidade</th><th>Próxima cobrança prevista</th><th>Operação</th><th aria-label="Ações"/></tr></thead>
      <tbody>{rows.length===0?<tr><td colSpan={8}>Nenhuma barbearia comercial cadastrada.</td></tr>:rows.map(row=><tr key={row.id}>
        <td><strong>{row.tradeName}</strong><div className="small muted">{row.ownerName} · {row.email}</div></td>
        <td>{row._count.units}</td><td>{row.pending||!row.subscription?"—":row.subscription.plan==="PRO"?"Pro":"Essencial"}</td>
        <td>{row.pending||!row.subscription?"Sem contrato":row.subscription.status==="ACTIVE"?"Ativa":row.subscription.status}</td>
        <td>{row.pending||!row.subscription?"—":currency.format(Number(row.subscription.monthlyAmount))}</td>
        <td>{!row.pending&&row.subscription?.nextBillingAt?dateFormat.format(row.subscription.nextBillingAt):"—"}</td>
        <td><StatusBadge status={row.status}/></td><td><Link className="btn secondary" href={"/admin/barbearias/"+row.id}>Ver cadastro <ArrowUpRight size={14}/></Link></td>
      </tr>)}</tbody></table></div>
  </section>
}
