import {prisma} from "@/lib/prisma";
import type {ErpWorkspace} from "@/lib/erp-workspace";
import {effectiveClubMember} from "@/lib/club-lifecycle";
import {CUSTOMER_REPORTS,APPOINTMENT_LABELS,dayKey,reportPeriod,monthKeys,allocateCents} from "./customer-reports-model";
type Query=Record<string,string|string[]|undefined>;
type Row={id:string;cells:string[];auditId?:string;group?:string};
type Choice={id:string;name:string};
const money=(n:number)=>(n/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const qty=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:3});
const date=(d:Date)=>d.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});
const sum=(n:number[])=>n.reduce((a,b)=>a+b,0);
const sourceName=(s:string)=>({MANUAL:"Recepção",CLIENT_APP:"App",APP:"App",ONLINE:"Online",WHATSAPP:"WhatsApp",CUSTOMER:"Cliente"} as Record<string,string>)[s]??s;
export async function loadCustomerReport(shopId:string,ws:ErpWorkspace,view:string,query:Query){
 const get=(k:string)=>typeof query[k]==="string"?(query[k] as string).trim().slice(0,120):"";
 const today=dayKey(new Date()),from=get("de")||today.slice(0,8)+"01",to=get("ate")||today;
 const simple=view==="relatorios-clientes-novos",frequency=view==="rel-cli-frequencia",appointments=view==="rel-cli-agendamento",products=view==="rel-cli-vendas-produtos",services=view==="rel-cli-servicos",periodServices=view==="rel-cli-periodo";
 const f={from,to,unit:simple?"":get("filial"),professional:simple?"":get("profissional"),plan:frequency?get("plano"):"",club:frequency||services?get("clube"):"",status:appointments?get("status"):"",source:appointments?get("origem"):"",customerStatus:appointments?get("clienteStatus"):"",item:products||services||periodServices?get("item"):"",inactive:!simple&&get("inativos")==="1"};
 const period=reportPeriod(from,to);
 const metrics:{label:string;value:string}[]=[],rows:Row[]=[],columns:string[]=[],notes:string[]=[],totals:string[]=[],sources:Choice[]=[],items:Choice[]=[];
 const [units,users]=simple?[[],[]] as [Choice[],Choice[]]:await Promise.all([prisma.barberShopUnit.findMany({where:{barberShopId:shopId},select:{id:true,name:true},orderBy:{name:"asc"}}),prisma.shopUser.findMany({where:{barberShopId:shopId,role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true,name:true},orderBy:{name:"asc"}})]);
 const plans=ws.clubPlans.map(p=>({id:p.id,name:p.name})),result={title:CUSTOMER_REPORTS[view],f,units,users,plans,items,sources,metrics,rows,columns,notes,totals,error:""};
 const metric=(label:string,value:number|string)=>metrics.push({label,value:typeof value==="number"?qty(value):value});
 if(!Object.hasOwn(CUSTOMER_REPORTS,view)||!period||(f.unit&&!units.some(u=>u.id===f.unit))||(f.professional&&!users.some(u=>u.id===f.professional))||(f.plan&&!plans.some(p=>p.id===f.plan))||!["","sim","nao"].includes(f.club)||!["","ativo","inativo"].includes(f.customerStatus)||(f.status&&!Object.hasOwn(APPOINTMENT_LABELS,f.status))){result.error="Confira os filtros e escolha um período válido de até 366 dias.";return result;}
 const now=new Date(),pending=ws.clubCharges.length?await prisma.financialEntry.findMany({where:{barberShopId:shopId,id:{in:ws.clubCharges.map(c=>c.entryId)},status:"PENDING",dueDate:{lte:now}},select:{id:true}}):[];
 const pendingIds=new Set(pending.map(p=>p.id)),blocked=new Set(ws.clubCharges.filter(c=>pendingIds.has(c.entryId)).map(c=>c.memberId));
 const memberMap=new Map<string,Set<string>>();
 for(const raw of ws.clubMembers){const m=effectiveClubMember(raw,now);if(m.status!=="ACTIVE"||blocked.has(m.id)||!(Date.parse(m.startedAt)<=now.getTime())||!(Date.parse(m.nextBillingAt)>now.getTime()))continue;const set=memberMap.get(m.customerId)??new Set<string>();set.add(m.planId);memberMap.set(m.customerId,set);}
 const hasClub=(id:string|null|undefined)=>!!id&&memberMap.has(id);
 const clubMatches=(id:string|null|undefined)=>(!f.club||(f.club==="sim")===hasClub(id))&&(!f.plan||!!id&&!!memberMap.get(id)?.has(f.plan));
 const clubLabel=(id:string|null|undefined)=>id?(hasClub(id)?"Com clube":"Sem clube"):"Não identificado";
 const customerMatches=(c:{active:boolean}|null)=>!c?f.customerStatus==="":f.customerStatus?c.active===(f.customerStatus==="ativo"):f.inactive||c.active;
 const unitWhere=f.unit?{unitId:f.unit}:{};
 notes.push("Clube e plano refletem a situação atual da assinatura, não necessariamente a situação histórica no dia do atendimento. Inativos são clientes com cadastro desativado.");
 if(simple){
   const customers=await prisma.customer.findMany({where:{barberShopId:shopId,createdAt:{gte:period.start,lt:period.end}},select:{id:true,name:true,phone:true,createdAt:true,active:true,unit:{select:{name:true}}},orderBy:{createdAt:"desc"},take:10001});
   if(customers.length>10000){result.error="Mais de 10.000 registros. Reduza o período.";return result;}
   const withClub=customers.filter(c=>hasClub(c.id)).length;
   metric("Clientes novos",customers.length);metric("Com clube",withClub);metric("Sem clube",customers.length-withClub);metric("Média por dia",(customers.length/((period.end.getTime()-period.start.getTime())/86400000)).toFixed(1));
   columns.push("Cliente","Telefone","Data do cadastro","Filial","Clube","Cadastro");
   for(const c of customers)rows.push({id:c.id,cells:[c.name,c.phone??"—",date(c.createdAt),c.unit?.name??"—",clubLabel(c.id),c.active?"Ativo":"Inativo"]});
 }else if(frequency||appointments){
   const appts=await prisma.appointment.findMany({where:{barberShopId:shopId,...unitWhere,startsAt:{gte:period.start,lt:period.end},...(f.professional?{barberId:f.professional}:{}),...(frequency?{status:"COMPLETED"}:{})},select:{id:true,customerId:true,barberId:true,startsAt:true,status:true,source:true,customer:{select:{name:true,phone:true,email:true,active:true}},barber:{select:{name:true}},service:{select:{name:true}},unit:{select:{name:true}}},orderBy:{startsAt:"desc"},take:10001});
   if(appts.length>10000){result.error="Mais de 10.000 agendamentos. Reduza o período.";return result;}
   sources.push(...[...new Set(appts.map(a=>a.source))].map(s=>({id:s,name:sourceName(s)})));
   const list=appts.filter(a=>customerMatches(a.customer)&&clubMatches(a.customerId)&&(!f.status||a.status===f.status)&&(!f.source||a.source===f.source));
   if(frequency){
    const months=monthKeys(from,to),grouped=new Map<string,{name:string;professional:string;counts:number[]}>();
    for(const a of list){if(!a.customerId||!a.customer)continue;const key=a.customerId+"|"+(a.barberId??""),r=grouped.get(key)??{name:a.customer.name,professional:a.barber?.name??"Sem preferência",counts:months.map(()=>0)};const i=months.indexOf(dayKey(a.startsAt).slice(0,7));if(i>=0)r.counts[i]++;grouped.set(key,r);}
    const ids=new Set(list.filter(a=>a.customerId&&a.customer).map(a=>a.customerId!));
    // Walk-in service commands with no appointment are additional visits, never count linked commands twice.
    if(!f.professional){
      const walkins=await prisma.serviceCommand.findMany({where:{barberShopId:shopId,...unitWhere,appointmentId:null,status:"CLOSED",customerId:{not:null},closedAt:{gte:period.start,lt:period.end},items:{some:{kind:"SERVICE"}}},select:{customerId:true,closedAt:true,customer:{select:{name:true,active:true}}},take:10001});
      if(walkins.length>10000){result.error="Mais de 10.000 atendimentos avulsos. Reduza o período.";return result;}
      for(const c of walkins){if(!c.customerId||!c.customer||!c.closedAt||!customerMatches(c.customer)||!clubMatches(c.customerId))continue;const key=c.customerId+"|walkin",r=grouped.get(key)??{name:c.customer.name,professional:"Avulso / não identificado",counts:months.map(()=>0)};const i=months.indexOf(dayKey(c.closedAt).slice(0,7));if(i>=0){r.counts[i]++;ids.add(c.customerId);}grouped.set(key,r);}
    }
    const visits=sum([...grouped.values()].map(r=>sum(r.counts))),withClub=[...ids].filter(hasClub).length;
    metric("Clientes atendidos",ids.size);metric("Total de visitas",visits);metric("Média por cliente",ids.size?(visits/ids.size).toFixed(1):"0");metric("Com clube",withClub);metric("Sem clube",ids.size-withClub);
    columns.push("Cliente","Profissional",...months.map(m=>m.slice(5)+"/"+m.slice(0,4)),"Total");
    for(const [id,r] of [...grouped].sort((a,b)=>a[1].name.localeCompare(b[1].name,"pt-BR")))rows.push({id,cells:[r.name,r.professional,...r.counts.map(String),String(sum(r.counts))]});
    totals.push("Total","",...months.map((_,i)=>String(sum([...grouped.values()].map(r=>r.counts[i])))),String(visits));
    notes.push("Frequência = agendamentos finalizados e comandas avulsas de serviços fechadas, com cliente identificado. Comandas vinculadas a agendamentos não são contadas duas vezes. Avulsos sem profissional identificado não entram no filtro por profissional.");
   }else{
    metric("Agendamentos",list.length);metric("Finalizados",list.filter(a=>a.status==="COMPLETED").length);metric("Cancelados",list.filter(a=>a.status==="CANCELED").length);metric("Não compareceram",list.filter(a=>a.status==="NO_SHOW").length);metric("Com clube",list.filter(a=>hasClub(a.customerId)).length);metric("Sem clube",list.filter(a=>a.customerId&&!hasClub(a.customerId)).length);
    columns.push("Filial","Profissional","Cliente","Telefone","E-mail","Serviço","Origem","Clube","Data e hora","Status","Cadastro");
    for(const a of list)rows.push({id:a.id,auditId:a.id,cells:[a.unit.name,a.barber?.name??"Sem preferência",a.customer?.name??"Cliente não identificado",a.customer?.phone??"—",a.customer?.email??"—",a.service?.name??"—",sourceName(a.source),clubLabel(a.customerId),date(a.startsAt),APPOINTMENT_LABELS[a.status]??a.status,a.customer?(a.customer.active?"Ativo":"Inativo"):"Não identificado"]});
    notes.push("O histórico utiliza o status atual dos agendamentos existentes; exclusões físicas antigas não podem ser reconstruídas. Cadastro ativo/inativo não é status de chegada.");
   }
 }else if(products||services||periodServices){
   const kind=products?"PRODUCT":"SERVICE";
   const catalog=products?await prisma.product.findMany({where:{barberShopId:shopId},select:{id:true,name:true,active:true},orderBy:{name:"asc"}}):await prisma.service.findMany({where:{barberShopId:shopId},select:{id:true,name:true,active:true},orderBy:{name:"asc"}});
   items.push(...catalog.filter(i=>f.inactive||i.active).map(i=>({id:i.id,name:i.name})));
   if(f.item&&!catalog.some(i=>i.id===f.item)){result.error="Item não encontrado.";return result;}
   const commands=await prisma.serviceCommand.findMany({where:{barberShopId:shopId,...unitWhere,status:"CLOSED",closedAt:{gte:period.start,lt:period.end},items:{some:{kind}}},select:{id:true,customerId:true,total:true,closedAt:true,customer:{select:{name:true,phone:true,active:true}},unit:{select:{name:true}},appointment:{select:{barberId:true,serviceId:true,barber:{select:{name:true}}}},items:{select:{id:true,kind:true,description:true,quantity:true,unitPrice:true,total:true}}},orderBy:{closedAt:"desc"},take:5001});
   if(commands.length>5000){result.error="Mais de 5.000 comandas. Reduza o período.";return result;}
   const links=new Map(products?ws.productLines.map(l=>[l.itemId,l.productId]):ws.serviceLines.map(l=>[l.itemId,l.serviceId])),sellers=new Map(ws.productSellerAssignments.map(l=>[l.itemId,l.userId])),names=new Map(users.map(u=>[u.id,u.name])),catalogMap=new Map(catalog.map(c=>[c.id,c]));
   type Sale={id:string;itemId:string;name:string;customerId:string|null;customer:string;phone:string;professional:string;unit:string;quantity:number;price:number;amount:number;at:Date};
   const sales:Sale[]=[];
   let unallocated=0;
   for(const command of commands){
    if(!customerMatches(command.customer)||!clubMatches(command.customerId))continue;
    const weights=command.items.map(i=>Math.max(0,Math.round(Number(i.total)*100))),total=Math.round(Number(command.total)*100);
    if(!sum(weights)&&total!==0){unallocated++;continue;}
    const allocations=allocateCents(total,weights);
    for(const [index,line] of command.items.entries()){
      if(line.kind!==kind)continue;
      const linked=links.get(line.id);
      // Use a unique exact catalog-name match for legacy rows, never attribute an unrelated appointment service.
      const matches=catalog.filter(c=>c.name.trim().toLocaleLowerCase("pt-BR")===line.description.trim().toLocaleLowerCase("pt-BR"));
      const catalogId=linked??(matches.length===1?matches[0].id:"");
      const item=catalogMap.get(catalogId);
      if((f.item&&f.item!==catalogId)||(!f.inactive&&item&&!item.active))continue;
      const professionalId=products?(sellers.get(line.id)??""):(command.appointment?.barberId??"");
      if(f.professional&&f.professional!==professionalId)continue;
      sales.push({id:line.id,itemId:catalogId||"legacy:"+line.description,name:item?.name??line.description,customerId:command.customerId,customer:command.customer?.name??"Cliente não identificado",phone:command.customer?.phone??"—",professional:names.get(professionalId)??(!products?command.appointment?.barber?.name:undefined)??"Não identificado",unit:command.unit.name,quantity:Number(line.quantity),price:Math.round(Number(line.unitPrice)*100),amount:allocations[index],at:command.closedAt!});
    }
   }
   const unique=new Set(sales.filter(s=>s.customerId).map(s=>s.customerId!)),amount=sum(sales.map(s=>s.amount)),quantity=sum(sales.map(s=>s.quantity));
   if(products){
    metric("Total vendido",money(amount));metric("Quantidade vendida",quantity);metric("Clientes compradores",unique.size);metric("Itens de venda",sales.length);
    const rank=(key:"name"|"professional")=>{const map=new Map<string,number>();for(const s of sales){if(s[key]==="Não identificado")continue;map.set(s[key],(map.get(s[key])??0)+(key==="name"?s.quantity:s.amount));}return [...map].sort((a,b)=>b[1]-a[1])[0]?.[0]??"—";};
    metric("Produto mais vendido",rank("name"));metric("Profissional com maior venda",rank("professional"));
    columns.push("Produto","Cliente","Telefone","Profissional","Filial","Data da compra","Quantidade","Valor");
    for(const s of sales)rows.push({id:s.id,cells:[s.name,s.customer,s.phone,s.professional,s.unit,date(s.at),qty(s.quantity),money(s.amount)]});
    totals.push("Total","","","","","",qty(quantity),money(amount));
   }else if(services){
    metric("Total faturado",money(amount));metric("Serviços realizados",quantity);metric("Clientes atendidos",unique.size);metric("Receita média por serviço",money(quantity?Math.round(amount/quantity):0));
    const byItem=new Map<string,Sale[]>();for(const s of sales){const list=byItem.get(s.itemId)??[];list.push(s);byItem.set(s.itemId,list);}
    metric("Serviço mais realizado",[...byItem.values()].sort((a,b)=>sum(b.map(s=>s.quantity))-sum(a.map(s=>s.quantity)))[0]?.[0].name??"—");
    columns.push("Serviço","Valor unitário praticado","Faturado","Quantidade realizada");
    for(const [id,list] of [...byItem].sort((a,b)=>a[1][0].name.localeCompare(b[1][0].name,"pt-BR"))){const prices=new Set(list.map(s=>s.price));rows.push({id,cells:[list[0].name,prices.size===1?money(list[0].price):"Variável",money(sum(list.map(s=>s.amount))),qty(sum(list.map(s=>s.quantity)))]});}
    totals.push("Total","",money(amount),qty(quantity));
   }else{
    const byCustomer=new Map<string,Sale[]>();for(const s of sales){if(!s.customerId)continue;const list=byCustomer.get(s.customerId)??[];list.push(s);byCustomer.set(s.customerId,list);}
    const withClub=[...byCustomer.keys()].filter(hasClub).length;
    metric("Total de clientes",byCustomer.size);metric("Com clube",withClub);metric("Sem clube",byCustomer.size-withClub);metric("Serviços realizados",quantity);
    columns.push("Cliente","Clube","Serviços","Quantidade");
    for(const [id,list] of [...byCustomer].sort((a,b)=>a[1][0].customer.localeCompare(b[1][0].customer,"pt-BR")))rows.push({id,group:clubLabel(id),cells:[list[0].customer,clubLabel(id),[...new Set(list.map(s=>s.name))].join(", "),qty(sum(list.map(s=>s.quantity)))]});
    notes.push("Clientes identificados com serviços em comandas fechadas no período, sem duplicação. Clientes sem cadastro não entram na divisão por clube.");
   }
   if(unallocated)notes.push(unallocated+" comanda(s) sem base de rateio válida não foram somadas.");
   notes.push("Vendas e serviços de comandas atualmente fechadas. O valor por item é rateado proporcionalmente ao total da comanda após descontos, incluindo itens de outras categorias na base. Preço unitário é o registrado na comanda. Dados antigos sem vínculo seguro não recebem identificação fictícia.");
 }
 return result;
}
