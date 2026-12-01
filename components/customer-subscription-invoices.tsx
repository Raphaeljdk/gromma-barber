import {loadSubscriptionInvoices,subscriptionAccount} from "@/lib/club-invoices";
import {clubIntegrationUnit} from "@/lib/club-integration-config";
import {openSubscriptionCheckout,reportClubPayment} from "@/app/erp/[tenant]/club-invoice-actions";
import {CustomerPixCopy} from "./customer-pix-copy";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {brl} from "@/lib/plans";
const date=(value:Date|string|null)=>value?new Date(value).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—";
export async function CustomerSubscriptionInvoices({tenant,token,shopId,customerId,ws,ok,error}:{tenant:string;token:string;shopId:string;customerId:string;ws:ErpWorkspace;ok?:string;error?:string}){
 const {rows,truncated}=await loadSubscriptionInvoices(shopId,ws,customerId);
 const members=ws.clubMembers.filter(m=>m.customerId===customerId);
 if(!rows.length&&!members.length)return null;
 const base="/meu-clube/"+encodeURIComponent(tenant)+"/"+encodeURIComponent(token);
 const open=rows.filter(r=>r.entry.status==="PENDING").reduce((n,r)=>n+Math.round(Number(r.entry.amount)*100),0);
 return <section id="faturas" style={{background:"#192129",padding:18,borderRadius:10,border:"1px solid #374151",display:"grid",gap:14}}>
 <div><small>Minha assinatura</small><h2 style={{margin:"4px 0"}}>Faturas e notas fiscais</h2><p>Valor em aberto nas faturas exibidas: <strong>{brl(open/100)}</strong></p></div>
 {ok&&<p role="status">Pagamento informado. A barbearia precisa confirmar o crédito; a fatura permanece em aberto até a baixa.</p>}{error&&<p role="alert">Não foi possível registrar a informação. Confira sua fatura ou fale com a barbearia.</p>}
 {members.filter(m=>m.status==="ACTIVE").map(m=><div key={m.id}><strong>{ws.clubPlans.find(p=>p.id===m.planId)?.name??"Plano"}</strong> · Próxima cobrança {date(m.nextBillingAt)}</div>)}
 {rows.map(({entry,charge,note,paymentReported,checkoutStarted})=>{const pending=entry.status==="PENDING",gateway=pending?clubIntegrationUnit(tenant,entry.unitId,"payments"):null,account=pending&&!gateway&&!checkoutStarted?subscriptionAccount(ws,entry):null;return <article key={entry.id} style={{border:"1px solid #48515e",padding:14,borderRadius:9,display:"grid",gap:8}}>
 <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><div><strong>{charge.planName}</strong><div>Vencimento: {date(entry.dueDate)}</div></div><div><strong>{brl(Number(entry.amount))}</strong><div>{entry.status==="PAID"?"Paga":entry.status==="CANCELED"?"Cancelada":entry.dueDate&&entry.dueDate<new Date()?"Vencida":"Em aberto"}</div></div></div>
 {pending&&gateway&&!paymentReported&&<form action={openSubscriptionCheckout}><input type="hidden" name="tenantCode" value={tenant}/><input type="hidden" name="accessToken" value={token}/><input type="hidden" name="entryId" value={entry.id}/><button style={{padding:11,borderRadius:7,background:"#168f76",border:0,color:"white"}}>Pagar fatura online</button><small style={{display:"block",marginTop:5}}>A confirmação ocorre após a liquidação informada pelo provedor.</small></form>}
 {pending&&(gateway||checkoutStarted)&&paymentReported&&<small>Pagamento informado, aguardando conferência.</small>}
 {pending&&checkoutStarted&&!gateway&&<small>Pagamento online já iniciado. Aguarde a conferência antes de pagar novamente.</small>}
 {pending&&account&&<><strong>Pagar com PIX</strong><small>Abra o aplicativo do seu banco, utilize a chave CNPJ abaixo e pague exatamente {brl(Number(entry.amount))}. Confira o nome do recebedor e o CNPJ antes de confirmar.</small><CustomerPixCopy pixKey={account.ownerCnpj.replace(/\D/g,"")}/>
 {paymentReported?<small>Pagamento informado, aguardando conferência.</small>:<form action={reportClubPayment}><input type="hidden" name="tenantCode" value={tenant}/><input type="hidden" name="accessToken" value={token}/><input type="hidden" name="entryId" value={entry.id}/><button style={{padding:9,borderRadius:7,background:"transparent",border:"1px solid #77d5b9",color:"#77d5b9"}}>Já realizei o pagamento</button></form>}</>}
 {pending&&!account&&!gateway&&!checkoutStarted&&<small>PIX indisponível: entre em contato com a barbearia para pagar esta fatura.</small>}
 {entry.status==="PAID"&&<small>Pagamento confirmado em {date(entry.paidAt)}.</small>}
 {note&&entry.status!=="CANCELED"?<a style={{color:"#77d5b9"}} href={base+"/nota/"+encodeURIComponent(entry.id)}>Baixar NFS-e nº {note.number} (PDF)</a>:entry.status!=="CANCELED"&&<small>{entry.status==="PAID"?"Nota fiscal aguardando emissão/disponibilização pela barbearia.":"Documento fiscal ainda não disponibilizado."}</small>}
 </article>})}
 {!rows.length&&<p>Nenhuma fatura gerada.</p>}{truncated&&<small>Exibindo as 1.000 faturas mais recentes.</small>}
 </section>;
}
