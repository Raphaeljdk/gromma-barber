import {prisma} from "@/lib/prisma";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {calculateCommission} from "@/lib/commission-calculation";
import {categoryName} from "@/lib/product-commission-rules";
import {dayKey,reportPeriod,allocateCents} from "@/lib/customer-reports-model";
import {estimatePaymentFees} from "@/lib/management-finance-model";
import {PROFESSIONAL_REPORTS,ticket,professionalMargin,validReceipt} from "./professional-reports-model";
type Query=Record<string,string|string[]|undefined>;
type Row={id:string;cells:string[]};
type Line={id:string;commandId:string;professionalId:string;customerId:string|null;kind:string;category:string;name:string;quantity:number;revenue:number;fee:number|null;commission:number|null};
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const knownSum=(a:(number|null)[])=>a.some(x=>x===null)?null:sum(a as number[]);
const brl=(v:number|null)=>v===null?"Não informado":(v/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const qty=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:3});
const cents=(n:unknown)=>Math.round(Number(n)*100);
export async function loadProfessionalReport(shopId:string,ws:ErpWorkspace,view:string,query:Query){
 const get=(k:string)=>typeof query[k]==="string"?(query[k] as string).trim().slice(0,120):"";
 const today=dayKey(new Date()),from=get("de")||today.slice(0,8)+"01",to=get("ate")||today,unit=get("filial"),professional=get("profissional"),category=get("categoria"),mc=view==="rel-pro-mc",distinct=view==="rel-pro-ticket-clientes";
 const period=reportPeriod(from,to);
 const [units,users]=await Promise.all([prisma.barberShopUnit.findMany({where:{barberShopId:shopId},select:{id:true,name:true},orderBy:{name:"asc"}}),prisma.shopUser.findMany({where:{barberShopId:shopId,role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true,name:true},orderBy:{name:"asc"}})]);
 const rows:Row[]=[],columns:string[]=[],metrics:{label:string;value:string}[]=[],categories:string[]=[],notes:string[]=[],totals:string[]=[];
 const result={title:PROFESSIONAL_REPORTS[view],f:{from,to,unit,professional,category},units,users,rows,columns,metrics,categories,notes,totals,error:""};
 const metric=(label:string,value:string|number)=>metrics.push({label,value:typeof value==="number"?qty(value):value});
 if(!Object.hasOwn(PROFESSIONAL_REPORTS,view)||!period||(unit&&!units.some(u=>u.id===unit))||(professional&&!users.some(u=>u.id===professional))){result.error="Confira os filtros e selecione um período válido de até 366 dias.";return result;}
 const unitWhere=unit?{unitId:unit}:{},selected=users.filter(u=>!professional||u.id===professional),userIds=new Set(selected.map(u=>u.id)),userNames=new Map(users.map(u=>[u.id,u.name]));
 const commands=await prisma.serviceCommand.findMany({where:{barberShopId:shopId,...unitWhere,status:"CLOSED",closedAt:{gte:period.start,lt:period.end}},select:{id:true,unitId:true,customerId:true,total:true,closedAt:true,appointment:{select:{barberId:true,serviceId:true,status:true}},items:{select:{id:true,kind:true,description:true,total:true,quantity:true}}},take:5001});
 if(commands.length>5000){result.error="Mais de 5.000 comandas. Reduza o período.";return result;}
 const receipts=new Map(ws.commandPayments.map(p=>[p.commandId,p])),sellers=new Map(ws.productSellerAssignments.map(p=>[p.itemId,p.userId])),serviceLinks=new Map(ws.serviceLines.map(p=>[p.itemId,p.serviceId])),productLinks=new Map(ws.productLines.map(p=>[p.itemId,p.productId]));
 const commissionMap=new Map<string,number>();
 if(mc)for(const u of selected){const rule=ws.commissionRules.find(r=>r.userId===u.id);const c=await calculateCommission(prisma,shopId,u.id,period.start,period.end,ws.settings.defaultCommissionPercent,rule?.percent??ws.settings.defaultCommissionPercent,ws.serviceCommissionOverrides,[],{workspace:ws,unitId:unit||undefined});for(const line of c.lines)if(line.category==="SERVICE")commissionMap.set(line.itemId,cents(line.commission));}
 const lines:Line[]=[];let missing=0,legacyFees=0,unassigned=0;
 for(const cmd of commands){
  const receipt=receipts.get(cmd.id),total=cents(cmd.total);
  if(!receipt||!cmd.closedAt||!validReceipt(total,receipt.amounts,receipt.paidAt,cmd.closedAt)){missing++;continue;}
  const weights=cmd.items.map(i=>Math.max(0,cents(i.total)));if(!sum(weights)&&total!==0){missing++;continue;}
  const revenue=allocateCents(total,weights),fee=receipt.feeSnapshotCents!==undefined?receipt.feeSnapshotCents:estimatePaymentFees(receipt.amounts,ws.unitPolicies[cmd.unitId]);
  const fees=fee===null?null:allocateCents(fee,revenue);
  if(receipt.feeSnapshotCents===undefined)legacyFees++;
  for(const [index,item] of cmd.items.entries()){
   if(item.kind!=="SERVICE"&&item.kind!=="PRODUCT")continue;
   if(item.kind==="SERVICE"&&["CANCELED","NO_SHOW"].includes(cmd.appointment?.status??""))continue;
   const userId=(item.kind==="PRODUCT"?sellers.get(item.id):undefined)??cmd.appointment?.barberId??"";
   if(!userId||!userNames.has(userId)){unassigned++;continue;}
   const serviceId=serviceLinks.get(item.id)??cmd.appointment?.serviceId,productId=productLinks.get(item.id);
   const cat=item.kind==="SERVICE"?(serviceId?ws.serviceCatalogSettings[serviceId]?.category||"Serviços":"Serviços"):categoryName(productId?ws.productCategoryAssignments[productId]:undefined);
   lines.push({id:item.id,commandId:cmd.id,professionalId:userId,customerId:cmd.customerId,kind:item.kind,category:cat,name:item.description,quantity:Number(item.quantity),revenue:revenue[index],fee:fees?fees[index]:null,commission:commissionMap.get(item.id)??(revenue[index]===0?0:null)});
  }
 }
 categories.push(...new Set([...(mc?lines.filter(l=>l.kind==="SERVICE"):lines).map(l=>l.category),...(mc?[]:["Assinaturas"])]));
 if(category&&!categories.includes(category)){result.error="Categoria sem registros nesse período. Selecione todas as categorias.";return result;}
 const scoped=lines.filter(l=>userIds.has(l.professionalId));
 if(mc){
  const visible=scoped.filter(l=>l.kind==="SERVICE"&&(!category||l.category===category));
  const grouped=new Map<string,Line[]>();for(const l of visible){const key=l.professionalId+"|"+l.name;const arr=grouped.get(key)??[];arr.push(l);grouped.set(key,arr);}
  const gross=sum(visible.map(l=>l.revenue)),comm=knownSum(visible.map(l=>l.commission)),fee=knownSum(visible.map(l=>l.fee)),margin=professionalMargin(gross,comm,fee);
  metric("Serviços realizados",sum(visible.map(l=>l.quantity)));metric("Valor bruto",brl(gross));metric("Comissões",brl(comm));metric("Taxas da maquininha",brl(fee));metric("MC operacional",brl(margin));metric("MC (%)",margin!==null&&gross?(100*margin/gross).toFixed(2)+"%":"—");
  columns.push("Profissional","Serviço realizado","Quantidade","Valor bruto","Comissão","Taxas","MC (R$)","MC (%)");
  for(const [id,ls] of [...grouped].sort((a,b)=>(userNames.get(a[1][0].professionalId)??"").localeCompare(userNames.get(b[1][0].professionalId)??"","pt-BR")||a[1][0].name.localeCompare(b[1][0].name,"pt-BR"))){const rev=sum(ls.map(l=>l.revenue)),c=knownSum(ls.map(l=>l.commission)),f=knownSum(ls.map(l=>l.fee)),m=professionalMargin(rev,c,f);rows.push({id,cells:[userNames.get(ls[0].professionalId)??"—",ls[0].name,qty(sum(ls.map(l=>l.quantity))),brl(rev),brl(c),brl(f),brl(m),m!==null&&rev?(100*m/rev).toFixed(2)+"%":"—"]});}
  totals.push("Total","",qty(sum(visible.map(l=>l.quantity))),brl(gross),brl(comm),brl(fee),brl(margin),margin!==null&&gross?(100*margin/gross).toFixed(2)+"%":"—");
  notes.push("MC operacional solicitada = valor dos serviços após descontos da comanda − comissão do profissional − taxas dos pagamentos. Não deduz custo direto, impostos, custos fixos ou pote; não equivale à MC completa do relatório Vendas e lucro. Comissão calculada pela regra cadastrada vigente; taxas congeladas quando disponíveis e rateadas por item.");
  if(legacyFees)notes.push(legacyFees+" comanda(s) sem taxa histórica utilizam a configuração atual, quando disponível. Taxas não configuradas não são presumidas como zero.");
 }else{
  // Receita de assinatura somente da primeira cobrança recebida e não estornada, atribuída ao vendedor registrado.
  const first=new Map<string,typeof ws.clubCharges[number]>();for(const c of [...ws.clubCharges].sort((a,b)=>a.periodStart.localeCompare(b.periodStart)))if(!first.has(c.memberId))first.set(c.memberId,c);
  const linked=new Map<string,typeof ws.clubSales[number]>();for(const s of ws.clubSales){const charge=first.get(s.memberId);if(charge&&s.sellerId&&userIds.has(s.sellerId)&&!linked.has(charge.entryId))linked.set(charge.entryId,s);}
  const paid=linked.size?await prisma.financialEntry.findMany({where:{barberShopId:shopId,...unitWhere,id:{in:[...linked.keys()]},type:"RECEIVABLE",status:"PAID",paidAt:{gte:period.start,lt:period.end}},select:{id:true,amount:true}}):[];
  const refunded=new Set(ws.clubRefunds.filter(r=>r.status==="COMPLETED").map(r=>r.entryId));
  const subs=new Map<string,{customerId:string;amount:number}[]>();for(const e of paid){const s=linked.get(e.id)!;if(refunded.has(e.id)||!s.sellerId)continue;const list=subs.get(s.sellerId)??[];list.push({customerId:s.customerId,amount:cents(e.amount)});subs.set(s.sellerId,list);}
  const allCustomers=new Set<string>(),allCommands=new Set<string>();let totalProducts=0,totalServices=0,totalSubs=0,omittedSubs=0,unknown=0;
  columns.push("Profissional","Faturamento produto","Ticket médio produto","Faturamento serviço","Ticket médio serviço","Valor em assinaturas","Ticket médio assinaturas","Faturamento total",distinct?"Clientes distintos":"Comandas","Ticket médio total");
  for(const u of selected){
   const all=scoped.filter(l=>l.professionalId===u.id),identified=all.filter(l=>l.customerId!==null),base=distinct?identified:all;
   const customerIds=new Set(identified.map(l=>l.customerId!)),commandIds=new Set(base.map(l=>l.commandId)),denom=distinct?customerIds.size:commandIds.size;
   const visible=base.filter(l=>!category||l.category===category);
   const p=category==="Assinaturas"?0:sum(visible.filter(l=>l.kind==="PRODUCT").map(l=>l.revenue)),s=category==="Assinaturas"?0:sum(visible.filter(l=>l.kind==="SERVICE").map(l=>l.revenue));
   const eligible=(subs.get(u.id)??[]).filter(x=>customerIds.has(x.customerId));
   const sub=!category||category==="Assinaturas"?sum(eligible.map(x=>x.amount)):0;
   omittedSubs+=sum((subs.get(u.id)??[]).filter(x=>!customerIds.has(x.customerId)).map(x=>x.amount));
   unknown+=all.length-identified.length;
   if(!denom&&!p&&!s&&!sub)continue;
   customerIds.forEach(x=>allCustomers.add(x));commandIds.forEach(x=>allCommands.add(x));totalProducts+=p;totalServices+=s;totalSubs+=sub;
   rows.push({id:u.id,cells:[u.name,brl(p),brl(ticket(p,denom)),brl(s),brl(ticket(s,denom)),brl(sub),brl(ticket(sub,denom)),brl(p+s+sub),qty(denom),brl(ticket(p+s+sub,denom))]});
  }
  const denom=distinct?allCustomers.size:allCommands.size,total=totalProducts+totalServices+totalSubs;
  metric("Faturamento selecionado",brl(total));metric(distinct?"Clientes distintos":"Comandas atendidas",denom);metric("Ticket médio total",brl(ticket(total,denom)));metric("Faturamento de produtos",brl(totalProducts));metric("Faturamento de serviços",brl(totalServices));metric("Assinaturas atribuídas",brl(totalSubs));
  totals.push("Total",brl(totalProducts),brl(ticket(totalProducts,denom)),brl(totalServices),brl(ticket(totalServices,denom)),brl(totalSubs),brl(ticket(totalSubs,denom)),brl(total),qty(denom),brl(ticket(total,denom)));
  notes.push("Ticket médio = faturamento selecionado dividido pela quantidade de "+(distinct?"clientes identificados distintos":"comandas fechadas atribuídas")+" no período. O filtro de categoria altera a receita; a base de clientes/comandas do profissional permanece a mesma. Totais deduplicam clientes e comandas entre profissionais; não são médias simples.");
  notes.push("Assinaturas: primeira cobrança paga, não estornada, vinculada ao vendedor e a cliente atendido por ele no período. Não se repete a receita integral do clube em cada profissional nem se trata o pote como receita. "+(omittedSubs?"Vendas de assinaturas sem atendimento vinculado excluídas: "+brl(omittedSubs)+".":""));
  if(distinct&&unknown)notes.push(unknown+" item(ns) sem cliente identificado excluídos do ticket por clientes distintos.");
 }
 if(missing)notes.push(missing+" comanda(s) sem recebimento conciliável excluídas.");
 if(unassigned)notes.push(unassigned+" item(ns) sem profissional identificável não foram atribuídos.");
 return result;
}
