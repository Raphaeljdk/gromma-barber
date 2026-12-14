import { prisma } from "@/lib/prisma";
import { PRICE_ID } from "@/lib/gromma-ai/token-credits";
import { tokenPaymentConfig } from "@/lib/gromma-ai/token-payments";
import { saveGrommaTokenPrice } from "@/app/admin/(panel)/actions";
import Link from "next/link";

export async function GrommaAiTokenAdmin({message}:{message?:string|string[]}){
 const [price,orders]=await Promise.all([
  prisma.grommaAiTokenPrice.findUnique({where:{id:PRICE_ID}}),
  prisma.grommaAiTokenOrder.findMany({orderBy:{createdAt:"desc"},take:20,include:{barberShop:{select:{tradeName:true}}}}),
 ]);
 const cfg=tokenPaymentConfig(),money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
 return <details className="card" style={{marginBottom:16}} open={message==="saved"||message==="invalid"?true:undefined}>
  <summary style={{cursor:"pointer",fontWeight:700}}>Gromma I.A. — preço e compras de tokens</summary>
  <p className="small muted">Preço global por 10.000 tokens. Vale para todas as novas compras; pedidos existentes mantêm o preço contratado.</p>
  <p className="small muted">Celcoin (Cel Payments): {cfg?(cfg.liveMode?"credenciais de produção presentes":"credenciais de teste presentes; só demonstração"):"não configurado"}</p>
  {message==="saved"&&<p role="status">Preço atualizado.</p>}{message==="invalid"&&<p role="alert">Informe um valor de R$ 0 a R$ 10.000,00.</p>}
  <form action={saveGrommaTokenPrice} className="grid">
   <label><span className="label">Valor do pacote de 10.000 tokens (R$)</span><input className="input" type="number" name="packPrice" step="0.01" min="0" max="10000" defaultValue={(price?.centsPerPack||0)/100} required/></label>
   <p className="small muted">R$ 0 desativa novas compras. Nenhum valor padrão é aplicado.</p>
   <button className="btn" type="submit">Salvar preço dos tokens</button>
  </form>
  <h3>Últimos pedidos</h3>
  {orders.length===0&&<p className="small muted">Nenhum pedido registrado.</p>}
  {orders.map(o=><div key={o.id} className="kv"><Link href={"/admin/barbearias/"+o.barberShopId}>{o.barberShop.tradeName}</Link><span>{o.tokens.toLocaleString("pt-BR")} tokens · {money.format(o.amountCents/100)} · {o.status}{!o.liveMode?" (teste)":""}</span></div>)}
 </details>;
}
