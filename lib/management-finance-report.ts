import {prisma} from "@/lib/prisma";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {calculateCommission} from "@/lib/commission-calculation";
import {validReceipt} from "@/lib/professional-reports-model";
import {classifyFinanceExpense} from "@/lib/finance-overview";
import {categoryName} from "@/lib/product-commission-rules";
import {PAYMENT_LABELS,type PaymentMethod} from "@/lib/checkout";
import {FINANCIAL_MANAGEMENT_REPORTS,moneyCents,sum,distributeCents,estimatePaymentFees,contribution,validManagementDate} from "./management-finance-model";
import {expenseTrend} from "./expense-trend";
type Query=Record<string,string|string[]|undefined>;
type Row={id:string;cells:string[];amount:number;unit:string;professional:string};
const brl=(c:number|null)=>c===null?"Não informado":(c/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const date=(d:Date|string)=>new Date(d).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});
const nullableSum=(values:(number|null)[])=>values.some(v=>v===null)?null:sum(values as number[]);
const rec=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export async function loadManagementFinanceReport(shopId:string,ws:ErpWorkspace,view:string,query:Query){
 const get=(k:string)=>typeof query[k]==="string"?(query[k] as string).trim().slice(0,120):"";
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const from=get("de")||today.slice(0,8)+"01",to=get("ate")||today,unit=get("filial"),professional=get("profissional"),category=get("categoria"),item=get("item"),customer=get("cliente");
 const start=new Date(from+"T00:00:00-03:00"),end=new Date(Date.parse(to+"T00:00:00-03:00")+86400000);
 const [units,users]=await Promise.all([prisma.barberShopUnit.findMany({where:{barberShopId:shopId},select:{id:true,name:true},orderBy:{name:"asc"}}),prisma.shopUser.findMany({where:{barberShopId:shopId,role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true,name:true},orderBy:{name:"asc"}})]);
 const unitNames=new Map(units.map(u=>[u.id,u.name])),userNames=new Map(users.map(u=>[u.id,u.name]));
 const metrics:{label:string;value:string;note?:string}[]=[],rows:Row[]=[],categories:string[]=[],items:{id:string;name:string;category:string}[]=[],columns:string[]=[],notes:string[]=[],groups:{name:string;amount:number}[]=[],byUnit:{name:string;amount:number}[]=[],byProfessional:{name:string;amount:number}[]=[];
 const expenseRows:Row[]=[];
 const expenseColumns=["Data da baixa","Descrição","Categoria","Subcategoria","Filial","Forma de pagamento","Situação","Valor"];
 const result={expenseRows,expenseColumns,expenseTrend:null as ReturnType<typeof expenseTrend>|null,title:FINANCIAL_MANAGEMENT_REPORTS[view],filters:{from,to,unit,professional,category,item,customer},units,users,metrics,rows,categories,items,columns,notes,groups,byUnit,byProfessional,error:""};
 if(!Object.hasOwn(FINANCIAL_MANAGEMENT_REPORTS,view)||!validManagementDate(from)||!validManagementDate(to)||from>to||(unit&&!unitNames.has(unit))||(professional&&!userNames.has(professional))){result.error="Confira o período e os filtros.";return result;}
 const unitWhere=unit?{unitId:unit}:{};
 const group=(list:{name:string;amount:number}[])=>{const map=new Map<string,number>();for(const r of list)map.set(r.name,(map.get(r.name)??0)+r.amount);return [...map].map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount)};
 const metric=(label:string,value:number|null,note?:string)=>metrics.push({label,value:brl(value),note});
 if(view==="rel-fin-faturamento"||view==="rel-fin-saidas"){
  const entries=await prisma.financialEntry.findMany({where:{barberShopId:shopId,...unitWhere,status:"PAID",...(view==="rel-fin-saidas"?{type:"PAYABLE" as const}:{}),paidAt:{gte:start,lt:end}},select:{id:true,description:true,category:true,type:true,amount:true,paidAt:true,unitId:true},orderBy:{paidAt:"desc"},take:10001});
  if(entries.length>10000){result.error="Mais de 10.000 lançamentos. Reduza o período.";return result;}
  const refundIds=new Set(ws.clubRefunds.filter(r=>r.status==="COMPLETED").map(r=>r.expenseId));
  const incoming=entries.filter(e=>e.type==="RECEIVABLE"),outgoing=entries.filter(e=>e.type==="PAYABLE"),refunds=outgoing.filter(e=>refundIds.has(e.id)||e.category==="Estorno de assinatura");
  const gross=sum(incoming.map(e=>moneyCents(e.amount))),expense=sum(outgoing.map(e=>moneyCents(e.amount))),refund=sum(refunds.map(e=>moneyCents(e.amount)));
  const list=view==="rel-fin-faturamento"?incoming:outgoing;
  categories.push(...new Set(list.map(e=>e.category)));const visible=list.filter(e=>!category||e.category===category);
  if(view==="rel-fin-faturamento"){
   metric("Faturamento bruto recebido",gross);metric("Receita após estornos registrados",gross-refund);metric("Despesas pagas",expense);metric("Resultado de caixa",gross-expense,"Não é lucro contábil.");
   result.expenseTrend=expenseTrend(outgoing.map(e=>({category:e.category,paidAt:e.paidAt!,amount:moneyCents(e.amount)})),from,to);
   for(const e of outgoing){
    const amount=moneyCents(e.amount),name=unitNames.get(e.unitId??"")??"Geral",meta=ws.financialEntryMetadata[e.id];
    const custom=meta?.customPaymentMethodId?ws.customPaymentMethods.find(m=>m.id===meta.customPaymentMethodId)?.name:undefined;
    const method=custom||(meta?.paymentMethod?PAYMENT_LABELS[meta.paymentMethod]:"Não informado");
    expenseRows.push({id:e.id,cells:[date(e.paidAt!),e.description,e.category.trim()||"Sem categoria",meta?.subcategory||"—",name,method,"Pago",brl(amount)],amount,unit:name,professional:""});
   }
  }
  else{metric("Total de despesas pagas",expense);metric("Estornos registrados",refund);metric("Demais despesas pagas",expense-refund);}
  if(category)metric("Total da categoria selecionada",sum(visible.map(e=>moneyCents(e.amount))));
  columns.push("Data","Descrição","Categoria","Filial","Valor");
  for(const e of visible){const amount=moneyCents(e.amount),name=unitNames.get(e.unitId??"")??"Geral";rows.push({id:e.id,cells:[date(e.paidAt!),e.description,e.category,name,brl(amount)],amount,unit:name,professional:""});}
  groups.push(...group(visible.map(e=>({name:e.category,amount:moneyCents(e.amount)}))));
  notes.push("Regime de caixa: somente lançamentos com baixa no período. Estornos concluídos já são despesas e não são deduzidos duas vezes. Taxas não lançadas no financeiro não representam saída confirmada.");
 }else if(view==="rel-fin-estornos"){
  const refunds=ws.clubRefunds.filter(r=>{const d=new Date(r.completedAt??r.requestedAt);return d>=start&&d<end});
  const origins=await prisma.financialEntry.findMany({where:{barberShopId:shopId,...unitWhere,id:{in:refunds.map(r=>r.entryId)}},select:{id:true,description:true,amount:true,unitId:true}});
  const byId=new Map(origins.map(e=>[e.id,e])),chargeById=new Map(ws.clubCharges.map(c=>[c.entryId,c.customerId]));
  const clients=await prisma.customer.findMany({where:{barberShopId:shopId,id:{in:origins.map(o=>chargeById.get(o.id)??"")}},select:{id:true,name:true}});
  const clientNames=new Map(clients.map(c=>[c.id,c.name]));
  const selected=refunds.flatMap(r=>{const origin=byId.get(r.entryId);if(!origin)return [];const name=clientNames.get(chargeById.get(r.entryId)??"")??origin.description;if(customer&&!name.toLowerCase().includes(customer.toLowerCase()))return [];return [{r,origin,name}];});
  const completed=selected.filter(x=>x.r.status==="COMPLETED");
  metric("Total estornado confirmado",sum(completed.map(x=>moneyCents(x.origin.amount))));
  metrics.push({label:"Estornos concluídos",value:String(completed.length)},{label:"Clientes",value:String(new Set(completed.map(x=>chargeById.get(x.r.entryId)??x.name)).size)});
  metric("Solicitações pendentes",sum(selected.filter(x=>x.r.status==="REQUESTED").map(x=>moneyCents(x.origin.amount))));
  columns.push("Data","Cliente","Filial","Origem","Motivo","Valor","Situação");
  for(const {r,origin,name} of selected){const amount=moneyCents(origin.amount),u=unitNames.get(origin.unitId??"")??"Geral";rows.push({id:r.id,cells:[date(r.completedAt??r.requestedAt),name,u,origin.description,r.reason,brl(amount),r.status==="COMPLETED"?"Concluído":"Pendente"],amount:r.status==="COMPLETED"?amount:0,unit:u,professional:""});}
  notes.push("Estornos de assinatura registrados no sistema. Reabertura de comanda é reversão interna, não devolução comprovada ao cliente.");
 }else{
  const commands=await prisma.serviceCommand.findMany({where:{barberShopId:shopId,...unitWhere,status:"CLOSED",closedAt:{gte:start,lt:end}},include:{items:true,customer:{select:{name:true}},appointment:{select:{barberId:true,serviceId:true}},unit:{select:{name:true}}},orderBy:{closedAt:"desc"},take:3001});
  if(commands.length>3000){result.error="Mais de 3.000 comandas. Reduza o período para manter totais completos.";return result;}
  const receipts=new Map(ws.commandPayments.map(p=>[p.commandId,p])),sellers=new Map(ws.productSellerAssignments.map(p=>[p.itemId,p.userId])),productLinks=new Map(ws.productLines.map(p=>[p.itemId,p.productId])),serviceLinks=new Map(ws.serviceLines.map(p=>[p.itemId,p.serviceId]));
  const [products,services]=await Promise.all([prisma.product.findMany({where:{barberShopId:shopId},select:{id:true,name:true,costPrice:true}}),prisma.service.findMany({where:{barberShopId:shopId},select:{id:true,name:true}})]);
  const productMap=new Map(products.map(p=>[p.id,p]));
  for(const p of products)items.push({id:"PRODUCT:"+p.id,name:p.name,category:categoryName(ws.productCategoryAssignments[p.id])});
  for(const s of services)items.push({id:"SERVICE:"+s.id,name:s.name,category:ws.serviceCatalogSettings[s.id]?.category||"Serviços"});
  categories.push(...new Set(items.map(i=>i.category)));
  const commissionMap=new Map<string,number>();
  if(view==="rel-fin-vendas-lucro")for(const user of users){
    const rule=ws.commissionRules.find(r=>r.userId===user.id);
    const calc=await calculateCommission(prisma,shopId,user.id,start,end,ws.settings.defaultCommissionPercent,rule?.percent??ws.settings.defaultCommissionPercent,ws.serviceCommissionOverrides,[],{workspace:ws,unitId:unit||undefined});
    for(const line of calc.lines)if(line.category!=="SUBSCRIPTION")commissionMap.set(line.itemId,(commissionMap.get(line.itemId)??0)+moneyCents(line.commission));
  }
  type Sale={id:string;itemId:string;name:string;category:string;unit:string;unitId:string;professional:string;professionalId:string;quantity:number;revenue:number;cost:number|null;commission:number|null;fee:number|null;fixed:number;customer:string;commandId:string;at:string;methods:string};
  const sales:Sale[]=[];let legacy=0,unreconciled=0;
  for(const command of commands){
   const payment=receipts.get(command.id),total=moneyCents(command.total);
   if(!payment||!command.closedAt||!validReceipt(total,payment.amounts,payment.paidAt,command.closedAt)){unreconciled++;continue;}
   const lines=command.items,weights=lines.map(i=>Math.max(0,moneyCents(i.total)));
   if(!sum(weights)&&total!==0){unreconciled++;continue;}
   const allocated=distributeCents(total,weights);
   const fee=payment.feeSnapshotCents!==undefined?payment.feeSnapshotCents:estimatePaymentFees(payment.amounts,ws.unitPolicies[command.unitId]),allocatedFees=fee===null?null:distributeCents(fee,allocated);
   for(const [index,line] of lines.entries()){
    if(view==="rel-fin-vendas-lucro"&&line.kind!=="PRODUCT"&&line.kind!=="SERVICE")continue;
    const productId=productLinks.get(line.id),serviceId=serviceLinks.get(line.id)??command.appointment?.serviceId??undefined,catalogId=line.kind==="PRODUCT"?productId:serviceId;
    const itemId=line.kind+":"+(catalogId??line.description),cat=line.kind==="PRODUCT"?categoryName(productId?ws.productCategoryAssignments[productId]:undefined):line.kind==="SERVICE"?(serviceId?ws.serviceCatalogSettings[serviceId]?.category||"Serviços":"Serviços"):"Outros lançamentos";
    const profId=(line.kind==="PRODUCT"?sellers.get(line.id):null)??command.appointment?.barberId??"",snapshot=payment.costSnapshots;
    if(!snapshot||!Object.hasOwn(snapshot,line.id)||payment.feeSnapshotCents===undefined)legacy++;
    const cost=snapshot&&Object.hasOwn(snapshot,line.id)?snapshot[line.id]:line.kind==="PRODUCT"?(productId&&productMap.has(productId)?Number(productMap.get(productId)!.costPrice):null):(serviceId?ws.serviceCatalogSettings[serviceId]?.costPrice??null:null);
    sales.push({id:line.id,itemId,name:line.description,category:cat,unit:command.unit.name,unitId:command.unitId,professional:userNames.get(profId)??"Sem profissional",professionalId:profId,quantity:Number(line.quantity),revenue:allocated[index],cost:cost===null?null:Math.round(cost*Number(line.quantity)*100),commission:commissionMap.has(line.id)?commissionMap.get(line.id)!:allocated[index]===0?0:null,fee:allocatedFees?allocatedFees[index]:null,fixed:0,customer:command.customer?.name??payment.customerName,commandId:command.id,at:date(command.closedAt!),methods:Object.entries(payment.amounts).filter(([,v])=>v>0).map(([k])=>PAYMENT_LABELS[k as PaymentMethod]??k).join(" + ")||"Sem recebimento"});
   }
  }
  if(unreconciled)notes.push(unreconciled+" comanda(s) sem recibo conciliável não integram os totais.");
  const visible=sales.filter(s=>(!professional||s.professionalId===professional)&&(!category||s.category===category)&&(!item||s.itemId===item)&&(!customer||s.customer.toLowerCase().includes(customer.toLowerCase())));
  byUnit.push(...group(visible.map(s=>({name:s.unit,amount:s.revenue}))));byProfessional.push(...group(visible.map(s=>({name:s.professional,amount:s.revenue}))));
  if(view==="rel-fin-movimentacoes"){
   columns.push("Comanda","Filial","Profissional","Cliente","Serviço / produto","Movimentação","Forma de pagamento","Valor","Data e hora");
   for(const s of visible)rows.push({id:s.id,cells:[s.commandId,s.unit,s.professional,s.customer,s.name,"Crédito",s.methods,brl(s.revenue),s.at],amount:s.revenue,unit:s.unit,professional:s.professional});
   const reversals=await prisma.adminAuditLog.findMany({where:{barberShopId:shopId,action:"COMMAND_REOPENED",createdAt:{gte:start,lt:end}},select:{id:true,createdAt:true,details:true},take:3001});
   if(reversals.length>3000){result.error="Muitas reversões. Reduza o período.";return result;}
   let reversed=0;
   for(const r of reversals){const d=rec(r.details),u=String(d.unitId??"");if((unit&&unit!==u)||professional||category||item||customer)continue;const amounts=rec(d.originalAmounts),amount=sum(Object.values(amounts).map(v=>typeof v==="number"&&Number.isSafeInteger(v)?v:0));reversed+=amount;rows.push({id:r.id,cells:[String(d.commandId??"—"),unitNames.get(u)??"Geral","—","—","Reabertura de comanda","Reversão interna",Object.keys(amounts).filter(k=>Number(amounts[k])>0).map(k=>PAYMENT_LABELS[k as PaymentMethod]??k).join(" + "),brl(-amount),date(r.createdAt)],amount:-amount,unit:unitNames.get(u)??"Geral",professional:""});}
   metric("Total de comandas recebidas vigentes",sum(visible.map(s=>s.revenue)));metrics.push({label:"Comandas",value:String(new Set(visible.map(s=>s.commandId)).size)});metric("Reversões internas",reversed);
   notes.push("Valores por item rateados proporcionalmente após descontos, considerando todos os itens da comanda; pagamentos são do recibo da comanda. Comandas reabertas não integram os recebimentos vigentes: as reversões são apresentadas separadamente, sem descontar duas vezes. Reversões antigas sem identificação por item ficam fora dos filtros específicos.");
  }else{
   const entries=await prisma.financialEntry.findMany({where:{barberShopId:shopId,...unitWhere,type:"PAYABLE",status:"PAID",paidAt:{gte:start,lt:end}},select:{id:true,category:true,amount:true,unitId:true}});
   const fixedEntries=entries.filter(e=>{const sub=ws.financialEntryMetadata[e.id]?.subcategory??"";const cfg=ws.financialCategories.find(c=>c.name===e.category&&c.subcategory===sub&&(c.type==="PAYABLE"||c.type==="BOTH"));return cfg?cfg.classification==="EXPENSE_FIXED":classifyFinanceExpense(e.category)==="fixas";});
   let unallocated=0;
   for(const entry of fixedEntries){const eligible=sales.filter(s=>!entry.unitId||s.unitId===entry.unitId);const amount=moneyCents(entry.amount);if(!sum(eligible.map(s=>s.revenue))){unallocated+=amount;continue;}const allocations=distributeCents(amount,eligible.map(s=>s.revenue));eligible.forEach((s,i)=>s.fixed+=allocations[i]);}
   const totals={revenue:sum(visible.map(s=>s.revenue)),cost:nullableSum(visible.map(s=>s.cost)),commission:nullableSum(visible.map(s=>s.commission)),fee:nullableSum(visible.map(s=>s.fee)),fixed:sum(visible.map(s=>s.fixed))};
   const complete=contribution(totals.revenue,totals.cost,totals.commission,totals.fee,totals.fixed);
   metric("Total de vendas",totals.revenue);metric("Lucro bruto",complete.gross);metric("Margem de contribuição",complete.mc,complete.percent===null?"Custos incompletos ou sem vendas":complete.percent.toFixed(1)+"% das vendas");metric("Resultado após custos fixos",complete.profit,"Estimativa gerencial");metric("Comissões calculadas",totals.commission);metric("Taxas estimadas",totals.fee);metric("Custos fixos rateados",totals.fixed);if(unallocated)metric("Custos fixos sem base de rateio",unallocated);
   const aggregate=new Map<string,Sale[]>();
   for(const s of visible){const key=s.itemId+"|"+s.professionalId;const arr=aggregate.get(key)??[];arr.push(s);aggregate.set(key,arr);}
   columns.push("Item","Categoria","Profissional","Quantidade","Vendas","Custo direto","Lucro bruto","Comissão","Taxas","MC (R$)","MC (%)","Custo fixo rateado","Resultado após fixos");
   for(const [id,list] of aggregate){const s=list[0],revenue=sum(list.map(x=>x.revenue)),cost=nullableSum(list.map(x=>x.cost)),commission=nullableSum(list.map(x=>x.commission)),fee=nullableSum(list.map(x=>x.fee)),fixed=sum(list.map(x=>x.fixed)),v=contribution(revenue,cost,commission,fee,fixed);rows.push({id,cells:[s.name,s.category,s.professional,String(sum(list.map(x=>x.quantity))),brl(revenue),brl(cost),brl(v.gross),brl(commission),brl(fee),brl(v.mc),v.percent===null?"—":v.percent.toFixed(1)+"%",brl(fixed),brl(v.profit)],amount:revenue,unit:s.unit,professional:s.professional});}
   if(legacy)notes.push(legacy+" linha(s) históricas sem custo ou taxa congelados usam o cadastro atual quando disponível.");
   notes.push("MC = vendas após descontos − custos diretos − comissões − taxas. Resultado após fixos = MC − custos fixos pagos, rateados pela receita da filial antes dos filtros de item/profissional. Não inclui tributos não cadastrados, outras despesas variáveis, bônus de assinatura ou pote; não é lucro líquido contábil.");
   notes.push("Comissões calculadas pelas regras atuais e faixas do período, não necessariamente o valor histórico pago. Campos ausentes permanecem não informados.");
  }
 }
 if(!byUnit.length)byUnit.push(...group(rows.map(r=>({name:r.unit,amount:r.amount}))));
 if(view==="rel-fin-vendas-lucro")rows.sort((a,b)=>b.amount-a.amount);
 return result;
}
