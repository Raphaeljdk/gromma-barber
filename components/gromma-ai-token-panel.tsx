import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { buyGrommaTokens, refreshGrommaTokenPayment } from "@/app/erp/[tenant]/gromma-ai-actions";
import { creditBalance, PACK_OPTIONS, PACK_TOKENS, PRICE_ID } from "@/lib/gromma-ai/token-credits";
import { tokenPaymentConfig, canCheckout, trustedCheckoutUrl } from "@/lib/gromma-ai/token-payments";

const number=new Intl.NumberFormat("pt-BR");
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const states:Record<string,string>={PENDING:"Aguardando pagamento",PAID:"Pago · tokens liberados",REVERSED:"Pagamento estornado",FAILED:"Checkout indisponível"};
export async function GrommaAiTokenPanel({shopId,tenantCode,included,used,canBuy,isDemo,ok,error}:{shopId:string;tenantCode:string;included:number;used:number;canBuy:boolean;isDemo:boolean;ok?:string;error?:string}){
 const [balance,pricing,orders]=await Promise.all([
  creditBalance(shopId),
  prisma.grommaAiTokenPrice.findUnique({where:{id:PRICE_ID}}),
  prisma.grommaAiTokenOrder.findMany({where:{barberShopId:shopId},orderBy:{createdAt:"desc"},take:15}),
 ]);
 const baseRemaining=Math.max(0,included-used),available=Math.max(0,balance),price=pricing?.centsPerPack||0;
 const config=tokenPaymentConfig(),enabled=canCheckout(config,isDemo)&&price>0;
 return <section className="erp-stacked-list" style={{border:"1px solid var(--border, #d8d8d8)",borderRadius:12,padding:16,margin:"16px 0"}}>
  <div className="erp-card-title"><div><span>Gromma I.A.</span><strong>Carteira de tokens</strong></div>{isDemo&&<span className="badge">Demonstração</span>}</div>
  <div className="grid grid-2">
   <div><small className="muted">Franquia mensal restante</small><h2>{number.format(baseRemaining)}</h2><small>de {number.format(included)} tokens incluídos</small></div>
   <div><small className="muted">Créditos extras disponíveis</small><h2>{number.format(available)}</h2><small>Acumulam para os próximos meses</small></div>
   <div><small className="muted">Disponível para uso</small><h2>{number.format(baseRemaining+available)}</h2></div>
   <div><small className="muted">Consumo mensal contabilizado</small><h2>{number.format(used)}</h2></div>
  </div>
  {baseRemaining+available<=included*0.1&&<p role="status" className="small">Saldo de tokens baixo. Compre créditos adicionais para continuar usando a IA.</p>}
  {balance<0&&<p role="alert" className="small">Há {number.format(-balance)} tokens extras utilizados sem cobertura (por exemplo, estorno). Novas recargas recompõem esse saldo primeiro.</p>}
  {ok==="token-checkout"&&<p role="status">A liberação depende da confirmação do Celcoin. Atualize a página para consultar o saldo.</p>}
  {error==="token-purchase"&&<p role="alert">Não foi possível iniciar a compra. Confira os valores e tente novamente.</p>}
  {canBuy&&<form className="erp-compact-form" action={buyGrommaTokens}>
   <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="requestId" value={randomUUID()}/><input type="hidden" name="quotedCents" value={price}/>
   <label><span className="label">Comprar tokens extras</span><select className="select" name="packs" disabled={!enabled}>{PACK_OPTIONS.map(p=><option key={p} value={p}>{number.format(p*PACK_TOKENS)} tokens{price>0?" — "+money.format(p*price/100):""}</option>)}</select></label>
   <label><span className="label">Forma de pagamento</span><select className="select" name="paymentMethod" disabled={!enabled}><option value="pix">PIX</option><option value="creditcard">Cartão de crédito</option></select></label>
   <button className="btn" disabled={!enabled} type="submit">Ir para pagamento Celcoin</button>
   {!enabled&&<p className="small muted">{price===0?"Preço ainda não definido pela administração da Gromma.":"Gateway de pagamento ainda não configurado para esta operação."}</p>}
   {enabled&&<p className="small muted">Pagamento no ambiente Celcoin, com os dados de cobrança da barbearia. Não informe dados de cartão no ERP. Créditos são liberados automaticamente após aprovação, não na abertura do checkout. Outros limites de segurança (consultas e orçamento) continuam válidos.</p>}
  </form>}
  <details><summary>Histórico de compras ({orders.length})</summary>
   {orders.length===0&&<p className="small muted">Nenhuma compra registrada.</p>}
   {orders.map(o=>{const url=trustedCheckoutUrl(o.checkoutUrl);return <div className="kv" key={o.id}><div><strong>{number.format(o.tokens)} tokens · {money.format(o.amountCents/100)}</strong><p className="small muted">{o.createdAt.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} · {states[o.status]||o.status} · {o.paymentMethod==="pix"?"PIX":"Cartão"}</p></div>{canBuy&&enabled&&o.status==="PENDING"&&o.liveMode===config?.liveMode&&url&&<div className="erp-stacked-list"><a className="btn secondary" href={url}>Continuar pagamento</a><form action={refreshGrommaTokenPayment}><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="orderId" value={o.id}/><button type="submit" className="btn secondary">Consultar pagamento</button></form></div>}</div>})}
  </details>
 </section>;
}
