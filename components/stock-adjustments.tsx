import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { stockBalanceMilli, formatQuantityMilli } from "@/lib/stock-balance";
import { categoryName, PRODUCT_COMMISSION_CATEGORIES, entryFormatName } from "@/lib/product-commission-rules";
import { StockAdjustmentForm } from "@/components/stock-adjustment-form";

type Query=Record<string,string|string[]|undefined>;
const get=(q:Query,k:string)=>{const v=q[k];return (Array.isArray(v)?v[0]:v??"").trim().slice(0,100)};
const detail=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const qty=(v:unknown)=>typeof v==="number"?formatQuantityMilli(v):"—";
const dateOk=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export async function StockAdjustments({shopId,tenantCode,units,canManage,query,categories,formats}:{shopId:string;tenantCode:string;units:{id:string;name:string}[];canManage:boolean;query:Query;categories:Record<string,string>;formats:Record<string,string>}) {
 const root="/erp/"+encodeURIComponent(tenantCode),base=root+"/estoque-ajuste";
 if(!canManage)return <section className="demo-section"><p className="notice">Ajustes restritos à gestão.</p></section>;
 const unit=units.find(u=>u.id===get(query,"unit"))??units[0];
 const category=get(query,"categoria"), search=get(query,"q");
 const productWhere:Prisma.ProductWhereInput={barberShopId:shopId,active:true,...(category?{id:{in:Object.entries(categories).filter(([,c])=>c===category).map(([id])=>id)}}:{}),...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{sku:{contains:search,mode:"insensitive"}}]}:{})};
 const products=unit?await prisma.product.findMany({where:productWhere,select:{id:true,name:true,sku:true},orderBy:{name:"asc"}}):[];
 const product=products.find(p=>p.id===get(query,"product"));
 const sums=unit&&product?await prisma.stockMovement.groupBy({by:["type"],where:{barberShopId:shopId,unitId:unit.id,productId:product.id},_sum:{quantity:true}}):[];
 const current=stockBalanceMilli(sums);
 const from=get(query,"de"),to=get(query,"ate"),direction=get(query,"direcao");
 const invalid=(from&&!dateOk(from))||(to&&!dateOk(to))||(from&&to&&from>to);
 const filters:Prisma.AdminAuditLogWhereInput[]=[...(unit?[{details:{path:["unitId"],equals:unit.id}}]:[]),...(product?[{details:{path:["productId"],equals:product.id}}]:[]),...(direction==="positivo"?[{details:{path:["differenceMilli"],gt:0}}]:direction==="negativo"?[{details:{path:["differenceMilli"],lt:0}}]:[])];
 const where:Prisma.AdminAuditLogWhereInput={barberShopId:shopId,action:"STOCK_ADJUSTMENT_APPLIED",AND:filters,...(!invalid&&(from||to)?{createdAt:{...(from?{gte:new Date(from+"T00:00:00-03:00")}:{}),...(to?{lt:new Date(Date.parse(to+"T00:00:00-03:00")+86400000)}:{})}}:{})};
 const rawPage=Number(get(query,"page")),page=Number.isSafeInteger(rawPage)&&rawPage>0?Math.min(rawPage,10000):1;
 const [logs,total,positive,negative]=invalid?[[],0,0,0]:await Promise.all([
  prisma.adminAuditLog.findMany({where,orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:20}),
  prisma.adminAuditLog.count({where}),
  prisma.adminAuditLog.count({where:{AND:[where,{details:{path:["differenceMilli"],gt:0}}]}}),
  prisma.adminAuditLog.count({where:{AND:[where,{details:{path:["differenceMilli"],lt:0}}]}}),
 ]);
 const messages:Record<string,string>={salvo:"Ajuste registrado. Saldo e histórico atualizados.",desatualizado:"O saldo mudou desde a consulta. Confira o novo saldo antes de confirmar.",invalido:"Confira produto, filial, quantidade, motivo e confirmação.",permissao:"Seu perfil não pode ajustar estoque.","sem-alteracao":"O saldo informado já corresponde ao sistema. Nenhuma movimentação registrada.",erro:"Não foi possível registrar o ajuste. Consulte o histórico e tente novamente."};
 const result=get(query,"resultado");
 const link=(p:number)=>base+"?"+new URLSearchParams({unit:unit?.id??"",product:product?.id??"",q:search,categoria:category,de:from,ate:to,direcao:direction,page:String(p)});
 return <section className="demo-section" id="estoque-ajuste">
  <div className="section-head"><div><div className="eyebrow">Estoque / Controle de divergências</div><h2>Ajuste de estoque</h2><p className="muted">Corrija a diferença entre o saldo físico e o sistema. Toda movimentação é registrada com responsável e motivo.</p></div><div className="actions"><Link className="btn secondary" href={root+"/estoque"}>Entrada e saída</Link> <Link className="btn secondary" href={root+"/estoque-balanco"}>Balanço físico</Link> <Link className="btn secondary" href={root+"/estoque-compras"}>Solicitar compra</Link></div></div>
  {messages[result]&&<p role="status" className={"notice "+(result==="salvo"?"success":"error-notice")}>{messages[result]}</p>}
  <div className="erp-kpi-row"><article><span>Ajustes no filtro</span><strong>{total}</strong></article><article><span>Entradas por ajuste</span><strong>{positive}</strong></article><article><span>Saídas por ajuste</span><strong>{negative}</strong></article></div>
  <div className="card"><h3>Novo ajuste</h3>
   {!unit?<p className="notice">Cadastre uma filial ativa.</p>:<>
   <form method="get" action={base} className="erp-quick-form">
    <div className="grid grid-3"><label><span className="label">Filial</span><select className="select" name="unit" defaultValue={unit.id}>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label><span className="label">Categoria</span><select className="select" name="categoria" defaultValue={category}><option value="">Todas</option>{PRODUCT_COMMISSION_CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
    <label><span className="label">Buscar produto / SKU</span><input className="input" name="q" defaultValue={search}/></label></div>
    <label><span className="label">Item da categoria</span><select className="select" name="product" defaultValue={product?.id??""}><option value="">Selecione</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} {p.sku?"— "+p.sku:""}</option>)}</select></label>
    <button className="btn secondary" type="submit">Consultar saldo</button>
   </form>
   {product&&<><p className="notice"><strong>{product.name}</strong> · {categoryName(categories[product.id])} · {entryFormatName(formats[product.id])} · {unit.name}</p><StockAdjustmentForm key={unit.id+product.id+current} tenantCode={tenantCode} unitId={unit.id} productId={product.id} current={current}/></>}
   </>}
  </div>
  <div className="card"><div className="section-head"><h3>Histórico de ajustes</h3><div className="actions"><Link className="btn secondary" href={root+"/auditoria-estoque"}>Auditoria de estoque</Link> <a className="btn secondary" href={base+"/exportar?"+new URLSearchParams({unit:unit?.id??"",product:product?.id??"",de:from,ate:to,direcao:direction})}>Exportar ajustes (Excel)</a></div></div>
   <form method="get" action={base} className="erp-quick-form"><input type="hidden" name="unit" value={unit?.id??""}/><input type="hidden" name="product" value={product?.id??""}/><input type="hidden" name="categoria" value={category}/><input type="hidden" name="q" value={search}/><div className="grid grid-3"><label><span className="label">De</span><input className="input" type="date" name="de" defaultValue={from}/></label><label><span className="label">Até</span><input className="input" type="date" name="ate" defaultValue={to}/></label><label><span className="label">Movimentação</span><select className="select" name="direcao" defaultValue={direction}><option value="">Todas</option><option value="positivo">Entrada</option><option value="negativo">Saída</option></select></label></div><button className="btn secondary" type="submit">Filtrar histórico</button></form>
   {invalid&&<p className="notice error-notice">Período inválido.</p>}
   <div className="table-wrap"><table><thead><tr><th>Data / responsável</th><th>Produto / filial</th><th>Antes</th><th>Depois</th><th>Diferença</th><th>Motivo / observação</th><th>Situação</th></tr></thead><tbody>
    {logs.map(log=>{const d=detail(log.details);return <tr key={log.id}><td>{log.createdAt.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}<div className="small muted">{log.adminEmail}</div></td><td><strong>{String(d.productName??"—")}</strong><div className="small muted">{String(d.unitName??"—")} · {String(d.sku??"—")}</div></td><td>{qty(d.currentMilli)}</td><td>{qty(d.countedMilli)}</td><td><strong>{Number(d.differenceMilli)>0?"+":""}{qty(d.differenceMilli)}</strong></td><td>{String(d.reason??"—")}<div className="small muted">{String(d.note??"")}</div></td><td><span className="badge approved">Aplicado</span></td></tr>})}
    {!logs.length&&<tr><td colSpan={7} className="muted">Nenhum ajuste encontrado.</td></tr>}
   </tbody></table></div>
   {total>20&&<nav className="cash-history-pagination">{page>1&&<Link href={link(page-1)}>Anterior</Link>}<span>Página {page} de {Math.ceil(total/20)}</span>{page*20<total&&<Link href={link(page+1)}>Próxima</Link>}</nav>}
  </div>
 </section>;
}
