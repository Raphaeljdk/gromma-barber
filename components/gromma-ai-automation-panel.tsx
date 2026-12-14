import { readUsageConfig, usageMonth, hasRates } from "@/lib/gromma-ai/usage-config";
import { randomUUID } from "node:crypto";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { GrommaAiTokenPanel } from "./gromma-ai-token-panel";
import { prisma } from "@/lib/prisma";
import { readAutomationConfig, automationKinds } from "@/lib/gromma-ai/automation-config";
import { metaConnections } from "@/lib/gromma-ai/meta";
import { saveGrommaAutomationConfig, saveGrommaConsent, resumeGrommaConversation, sendGrommaHumanReply, saveGrommaUsageConfig, takeGrommaConversation } from "@/app/erp/[tenant]/gromma-ai-actions";
const labels={confirmation:"Confirmação (2 h)",birthday:"Aniversário",delinquency:"Inadimplência",winback:"Recuperação",repurchase:"Recompra"};
export async function GrommaAiAutomationPanel({shopId,tenantCode,features,canManage,canOperate,ok,error}:{shopId:string;tenantCode:string;features:unknown;canManage:boolean;canOperate:boolean;ok?:string;error?:string}){
 if(!canOperate)return null;
 const viewer=await requireTenantAccess(tenantCode);
 const platformAdmin=viewer.type==="ADMIN";
 const canBuy=platformAdmin||viewer.role==="OWNER";
 const shop=await prisma.barberShop.findUniqueOrThrow({where:{id:shopId},select:{isDemo:true}});
 const config=readAutomationConfig(features);
 const usageConfig=readUsageConfig(features), month=usageMonth();
 const [products,deliveries,human,contacts,usage,bot]=await Promise.all([
  prisma.product.findMany({where:{barberShopId:shopId,active:true},select:{id:true,name:true},orderBy:{name:"asc"}}),
  prisma.grommaAiDelivery.groupBy({by:["kind","status"],where:{barberShopId:shopId},_count:{_all:true}}),
  prisma.grommaAiConversation.findMany({where:{barberShopId:shopId,status:"HUMAN"},orderBy:{updatedAt:"desc"},take:30,select:{id:true,customerPhone:true,whatsappKey:true,lastInboundAt:true,updatedAt:true,messages:{orderBy:{createdAt:"desc"},take:5,select:{role:true,content:true}}}}),
  prisma.grommaAiContact.count({where:{barberShopId:shopId,OR:[{marketingConsent:true},{utilityConsent:true}]}}),
  prisma.grommaAiUsage.findUnique({where:{barberShopId_month:{barberShopId:shopId,month}}}),
  prisma.grommaAiConversation.findMany({where:{barberShopId:shopId,status:"BOT",whatsappKey:{not:null}},orderBy:{updatedAt:"desc"},take:30,select:{id:true,customerPhone:true,messages:{orderBy:{createdAt:"desc"},take:5,select:{role:true,content:true}}}})
 ]);
 const configured=metaConnections().some(c=>c.shopId===shopId);
 return <article className="card erp-workspace-card">
  <div className="erp-card-title"><div><span>Gromma I.A.</span><strong>Operação e automações</strong></div><span>{configured?"Credenciais Meta cadastradas":"Meta não configurada"}</span></div>
  {ok?.startsWith("gromma-")&&<p role="status">Configuração salva.</p>}
  {error?.startsWith("gromma-")&&<p role="alert">Confira os dados e tente novamente.</p>}
  <GrommaAiTokenPanel shopId={shopId} tenantCode={tenantCode} included={usage?.includedTokens??Math.max(usageConfig.monthlyTokens,usage?.accountedTokens||0)} used={usage?.accountedTokens||0} canBuy={canBuy} isDemo={shop.isDemo} ok={ok} error={error}/>
  <div className="erp-stacked-list"><p><strong>Consumo Groq ({month})</strong></p><p>Consultas: {usage?.requests||0} / {usageConfig.monthlyRequests}</p><p>Tokens informados: entrada {usage?.inputTokens||0} · saída {usage?.outputTokens||0} · solicitações sem medição final: {usage?.unsettled||0}</p><p>Custo estimado Groq: {hasRates(usageConfig)?new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(usage?.estimatedMicros||0)/1000000):"Tarifas não configuradas"} · não inclui Meta.</p></div>
  {platformAdmin&&<details><summary>Limites de consumo e orçamento Groq</summary><form className="erp-compact-form" action={saveGrommaUsageConfig}>
   <input type="hidden" name="tenantCode" value={tenantCode}/>
   <label><span className="label">Tokens incluídos por mês (alterações entram na próxima franquia mensal)</span><input className="input" type="number" name="monthlyTokens" min={10000} max={100000000} defaultValue={usageConfig.monthlyTokens} required/></label>
   <label><span className="label">Consultas por mês</span><input className="input" type="number" name="monthlyRequests" min={1} max={100000} defaultValue={usageConfig.monthlyRequests} required/></label>
   <label><span className="label">Orçamento estimado em centavos (0 desativa)</span><input className="input" type="number" name="monthlyBudgetCents" min={0} max={200000} defaultValue={usageConfig.monthlyBudgetCents} required/></label>
   <label><span className="label">Tarifa entrada por milhão de tokens em centavos de R$</span><input className="input" type="number" name="inputRateCents" min={0} max={1000000} defaultValue={usageConfig.inputRateCents} required/></label>
   <label><span className="label">Tarifa saída por milhão de tokens em centavos de R$</span><input className="input" type="number" name="outputRateCents" min={0} max={1000000} defaultValue={usageConfig.outputRateCents} required/></label>
   <button className="btn" type="submit">Salvar limites</button>
  </form></details>}
  <p className="small muted">Contatos com consentimento: {contacts}. Aceito pela Meta não significa entregue ao cliente.</p>
  <div className="erp-stacked-list">{deliveries.map(d=><div key={d.kind+d.status}>{d.kind} · {d.status} · {d._count._all}</div>)}</div>
  {canManage&&<>
   <details><summary>Modelos Meta, aniversários e recompra</summary>
    <form className="erp-compact-form" action={saveGrommaAutomationConfig}>
     <input type="hidden" name="tenantCode" value={tenantCode}/>
     {automationKinds.map(kind=><label key={kind}><span className="label">{labels[kind]} — nome do modelo aprovado</span><input className="input" name={"template_"+kind} defaultValue={config.templates[kind]} pattern="[a-z0-9_]{1,100}" maxLength={100}/></label>)}
     <label><span className="label">Mensagem personalizada de aniversário</span><textarea className="textarea" name="birthdayMessage" rows={2} maxLength={250} defaultValue={config.birthdayMessage}/></label>
     <label><span className="label">Início de envios (hora local)</span><input className="input" type="number" name="sendStartHour" min={0} max={23} defaultValue={config.sendStartHour} required/></label>
     <label><span className="label">Fim de envios (hora local; 24 = meia-noite)</span><input className="input" type="number" name="sendEndHour" min={1} max={24} defaultValue={config.sendEndHour} required/></label>
     <p className="small muted">Confirmações de agenda mantêm a antecedência de duas horas.</p>
     <label><span className="label">Dias de inatividade (separados por vírgula)</span><input className="input" name="followupDays" defaultValue={config.followupDays.join(",")} required/></label>
     <label><span className="label">Produto para configurar recompra</span><select className="select" name="productId"><option value="">Não alterar produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} · {config.productRepurchaseDays[p.id]||0} dias</option>)}</select></label>
     <label><span className="label">Prazo de recompra (0 desativa)</span><input className="input" type="number" name="productDays" min={0} max={3650} defaultValue={0}/></label>
     <button className="btn" type="submit">Salvar automações</button>
    </form>
   </details>
   <details><summary>Registrar ou revogar consentimento</summary>
    <form className="erp-compact-form" action={saveGrommaConsent}>
     <input type="hidden" name="tenantCode" value={tenantCode}/>
     <label><span className="label">Telefone cadastrado</span><input className="input" name="phone" required placeholder="+55 DDD telefone"/></label>
     <label><input type="checkbox" name="utility"/> Autoriza lembretes de agendamento e cobrança</label>
     <label><input type="checkbox" name="marketing"/> Autoriza ofertas, aniversário e recuperação</label>
     <label><span className="label">Evidência da escolha do cliente (não inserir documentos)</span><input className="input" name="evidence" minLength={10} maxLength={300} required/></label>
     <button className="btn" type="submit">Registrar preferência</button>
    </form>
   </details>
  </>}
  <details><summary>Conversas com IA ({bot.length})</summary>{bot.map(c=><details key={c.id}><summary>{c.customerPhone}</summary>{c.messages.slice().reverse().map((m,i)=><p key={i}>{m.role}: {m.content}</p>)}<form action={takeGrommaConversation}><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="conversationId" value={c.id}/><button className="btn" type="submit">Assumir atendimento</button></form></details>)}</details>
  <details><summary>Atendimento humano ({human.length})</summary>
   {human.map(c=><details key={c.id}><summary>{c.customerPhone||"Simulador"} · {c.updatedAt.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</summary>
    {c.messages.slice().reverse().map((m,i)=><p key={i}><strong>{m.role}:</strong> {m.content}</p>)}
    {c.whatsappKey&&c.lastInboundAt&&Date.now()-c.lastInboundAt.getTime()<23*3600000&&<form className="erp-compact-form" action={sendGrommaHumanReply}><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="conversationId" value={c.id}/><input type="hidden" name="messageKey" value={"human:"+randomUUID()}/><textarea className="textarea" name="message" maxLength={1200} required placeholder="Responder pelo WhatsApp"/><button className="btn" type="submit">Enviar resposta</button></form>}
    <form action={resumeGrommaConversation}><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="conversationId" value={c.id}/><button className="btn" type="submit">Devolver à IA</button></form>
   </details>)}
  </details>
 </article>;
}
