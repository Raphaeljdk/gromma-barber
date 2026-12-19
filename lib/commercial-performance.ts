import { prisma } from "@/lib/prisma";
import type { ErpWorkspace } from "@/lib/erp-workspace";
import { allocateCents } from "@/lib/customer-reports-model";
import { validReceipt } from "@/lib/professional-reports-model";
import { categoryName } from "@/lib/product-commission-rules";
import { calculateSubscriptionPot,loadPotWindow } from "@/lib/subscription-commission-pool";
import { isMonth, fourMonths, monthOf, serviceKind, summarizeSales, type Sale } from "./commercial-performance-model";

const cents = (amount: unknown) => Math.round(Number(amount)*100);
const limit = 20_000;

/** The shop report counts each reconciled command line and each paid club invoice once.
 * Individual results count services performed, product seller, and initial club payment
 * attributed to the registered seller (renewals remain shop revenue). */
export async function loadCommercialPerformance(shopId:string, ws:ErpWorkspace, unitId?:string, ownId?:string, now=new Date(),from="",to="") {
  const months=fourMonths(monthOf(now));
  if(isMonth(from)&&isMonth(to)&&from<=to&&to<=monthOf(now)){
    const cursor=new Date(from+"-01T12:00:00Z");
    months.length=0;
    while(cursor.toISOString().slice(0,7)<=to){
      if(months.length>=12)throw Error("Selecione até 12 meses.");
      months.push(cursor.toISOString().slice(0,7));
      cursor.setUTCMonth(cursor.getUTCMonth()+1);
    }
  }
  const start=new Date(months[0]+"-01T00:00:00-03:00");
  const boundary=new Date(months[months.length-1]+"-01T03:00:00Z");
  boundary.setUTCMonth(boundary.getUTCMonth()+1);
  const end=new Date(Math.min(now.getTime()+1,+boundary));
  const scope={barberShopId:shopId,...(unitId?{unitId}:{})};
  const refundMap=new Map(ws.clubRefunds.filter(r=>r.status==="COMPLETED"&&r.completedAt&&new Date(r.completedAt)>=start&&new Date(r.completedAt)<end).map(r=>[r.entryId,r]));
  const assignedProducts=ownId?ws.productSellerAssignments.filter(p=>p.userId===ownId).map(p=>p.itemId):[];
  const cycleCharges=ws.clubCharges.filter(c=>new Date(c.periodEnd)>start&&new Date(c.periodStart)<end);
  const [people,commands,clubEntries,catalog,cyclePayments]=await Promise.all([
    prisma.shopUser.findMany({where:{barberShopId:shopId,role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true,name:true,active:true,unitId:true},orderBy:{name:"asc"}}),
    prisma.serviceCommand.findMany({where:{...scope,status:"CLOSED",closedAt:{gte:start,lt:end},...(ownId?{OR:[{appointment:{barberId:ownId}},{items:{some:{id:{in:assignedProducts}}}}]}:{})},select:{id:true,total:true,closedAt:true,customerId:true,
      appointment:{select:{id:true,barberId:true,serviceId:true,status:true,service:{select:{name:true}}}},
      items:{select:{id:true,kind:true,description:true,total:true,quantity:true},orderBy:[{createdAt:"asc"},{id:"asc"}]}},take:limit+1}),
    prisma.financialEntry.findMany({where:{...scope,type:"RECEIVABLE",status:"PAID",category:"Clube de assinaturas",OR:[{paidAt:{gte:start,lt:end}},{id:{in:[...refundMap.keys()]},paidAt:{lt:end}}]},select:{id:true,amount:true,paidAt:true},take:limit+1}),
    prisma.service.findMany({where:{barberShopId:shopId},select:{id:true,name:true}}),
    cycleCharges.length?prisma.financialEntry.findMany({where:{barberShopId:shopId,id:{in:[...new Set(cycleCharges.map(c=>c.entryId))]},type:"RECEIVABLE",category:"Clube de assinaturas",status:"PAID",paidAt:{lt:end}},select:{id:true,paidAt:true}}):Promise.resolve([]),
  ]);
  const error=commands.length>limit||clubEntries.length>limit?"Volume acima de 20.000 registros. Selecione uma filial para consultar o histórico com segurança.":"";
  const ids=new Set(people.map(p=>p.id));
  const serviceNames=new Map(catalog.map(s=>[s.name,s.id]));
  const linkedServices=new Map(ws.serviceLines.map(l=>[l.itemId,l.serviceId]));
  const linkedProducts=new Map(ws.productLines.map(l=>[l.itemId,l.productId]));
  const sellers=new Map(ws.productSellerAssignments.map(l=>[l.itemId,l.userId]));
  const payments=new Map(ws.commandPayments.map(p=>[p.commandId,p]));
  const sales:Sale[]=[];let omitted=0,unassigned=0,unknownCharges=0;
  const paidCycles=new Map(cyclePayments.map(p=>[p.id,p.paidAt?.getTime()??Infinity]));
  const refundAt=new Map(ws.clubRefunds.filter(r=>r.status==="COMPLETED"&&r.completedAt).map(r=>[r.entryId,Date.parse(r.completedAt!)]));
  const cyclesByMember=new Map<string,typeof cycleCharges>();
  for(const charge of cycleCharges){const rows=cyclesByMember.get(charge.memberId)??[];rows.push(charge);cyclesByMember.set(charge.memberId,rows);}
  const membersByCustomer=new Map<string,ErpWorkspace["clubMembers"]>();
  for(const member of ws.clubMembers){const rows=membersByCustomer.get(member.customerId)??[];rows.push(member);membersByCustomer.set(member.customerId,rows);}
  const isSubscriber=(customerId:string|null,at:Date)=>{
    if(!customerId)return false;
    const time=at.getTime();
    return (membersByCustomer.get(customerId)??[]).some(member=>{
      const ended=Math.min(...[member.canceledAt,member.brokenAt,member.cancelEffectiveAt].map(value=>value?Date.parse(value):Infinity));
      return Date.parse(member.startedAt)<=time && time<ended && (cyclesByMember.get(member.id)??[]).some(cycle=>
        Date.parse(cycle.periodStart)<=time && time<Date.parse(cycle.periodEnd) &&
        (paidCycles.get(cycle.entryId)??Infinity)<=time && (refundAt.get(cycle.entryId)??Infinity)>time);
    });
  };
  const bookedByAppointment=new Map(ws.bookedServices.map(b=>[b.appointmentId,b.services]));
  const add=(sale:Sale)=>{
    if(ownId && sale.professionalId!==ownId)return;
    if(!sale.professionalId)unassigned++;
    sales.push(sale);
  };
  if(!error)for(const command of commands){
    const total=cents(command.total),receipt=payments.get(command.id);
    if(!receipt||!command.closedAt||!validReceipt(total,receipt.amounts,receipt.paidAt,command.closedAt)){omitted++;continue;}
    const weights=command.items.map(item=>Math.max(0,cents(item.total)));
    if(total!==0&&!weights.some(Boolean)){omitted++;continue;}
    const shares=allocateCents(total,weights);
    const month=monthOf(command.closedAt),subscriber=isSubscriber(command.customerId,command.closedAt);
    const booked=command.appointment?bookedByAppointment.get(command.appointment.id)??[]:[];
    for(const [i,item] of command.items.entries()){
      const amount=shares[i],qty=Number(item.quantity);
      if(item.kind==="SERVICE"){
        if(["CANCELED","NO_SHOW"].includes(command.appointment?.status??""))continue;
        const serviceId=linkedServices.get(item.id)??booked.find(s=>s.name===item.description)?.id??serviceNames.get(item.description)??null;
        const professionalId=command.appointment?.barberId??null;
        const kind=serviceKind(command.appointment?.serviceId??null,booked.find(s=>s.id===command.appointment?.serviceId)?.name??command.appointment?.service?.name??null,serviceId,item.description);
        add({month,professionalId:professionalId&&ids.has(professionalId)?professionalId:null,kind,
          category:(serviceId?ws.serviceCatalogSettings[serviceId]?.category:null)||"Serviços",cents:amount,quantity:qty,subscriber});
      }else if(item.kind==="PRODUCT"){
        const productId=linkedProducts.get(item.id);
        const professionalId=sellers.get(item.id)??command.appointment?.barberId??null;
        add({month,professionalId:professionalId&&ids.has(professionalId)?professionalId:null,kind:"product",
          category:categoryName(productId?ws.productCategoryAssignments[productId]:undefined),cents:amount,quantity:qty,subscriber});
      }
    }
  }
  const firstCharges=new Map<string,ErpWorkspace["clubCharges"][number]>();
  for(const charge of [...ws.clubCharges].sort((a,b)=>a.periodStart.localeCompare(b.periodStart)||a.entryId.localeCompare(b.entryId)))
    if(!firstCharges.has(charge.memberId))firstCharges.set(charge.memberId,charge);
  const sellerByEntry=new Map<string,string>();
  for(const sale of [...ws.clubSales].sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id))){
    const charge=firstCharges.get(sale.memberId);
    if(charge&&sale.sellerId&&ids.has(sale.sellerId)&&!sellerByEntry.has(charge.entryId))sellerByEntry.set(charge.entryId,sale.sellerId);
  }
  const charges=new Map(ws.clubCharges.map(c=>[c.entryId,c]));
  if(!error)for(const entry of clubEntries){
    const charge=charges.get(entry.id);
    if(!charge||!entry.paidAt){unknownCharges++;continue;}
    const professionalId=sellerByEntry.get(entry.id)??null;
    const amount=cents(entry.amount);
    if(entry.paidAt>=start&&entry.paidAt<end)add({month:monthOf(entry.paidAt),professionalId,kind:"subscription",category:charge.planName||"Assinaturas",cents:amount,quantity:1});
    const refund=refundMap.get(entry.id);
    if(refund?.completedAt)add({month:monthOf(new Date(refund.completedAt)),professionalId,kind:"subscription",category:charge.planName||"Assinaturas",cents:-amount,quantity:-1});
  }
  const shop=ownId?null:summarizeSales(months,sales);
  const professionals=people.filter(p=>(!ownId||p.id===ownId)&&(p.active||sales.some(s=>s.professionalId===p.id))).map(p=>({...p,series:summarizeSales(months,sales,p.id)}));
  if(!error){
    // Same established rateio as the commission screen, not gross revenue or seller commission.
    const window=await loadPotWindow(prisma,shopId,ws,start,end,unitId);
    const pots=await Promise.all(months.map((month,index)=>calculateSubscriptionPot(
      prisma,shopId,ws,new Date(month+"-01T00:00:00-03:00"),
      index===months.length-1?end:new Date(months[index+1]+"-01T00:00:00-03:00"),
      people.map(p=>p.id),unitId,window,
    )));
    for(const [index,month] of months.entries()){
      const pot=pots[index];
      if(shop)shop.pot[month]={percent:pot.percent,cents:pot.potCents};
      for(const professional of professionals){
        const share=pot.distributions[professional.id];
        professional.series.pot[month]={percent:pot.assignedCents>0?(share?.sharePercent??0):null,cents:share?.amountCents??0};
      }
    }
  }
  return {months,error,people:ownId?people.filter(p=>p.id===ownId):people,shop,professionals,omitted,unassigned,unknownCharges};
}
