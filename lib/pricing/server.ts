import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readWorkspace } from "@/lib/erp-workspace";
import { effectiveServiceMinutes } from "@/lib/service-scheduling";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { agendaDateKey } from "@/lib/agenda";
import { unitHours } from "@/lib/unit-hours";
import { estimateScheduledMinutes } from "./schedule";
import { decimal, productiveCapacity, materialCost, servicePrice, planPrice, packagePrice, planCapacity, PricingError, ENGINE_VERSION, type Deduction } from "./engine";
import type { BasketConfig, CostProfile, PricingData, SheetConfig } from "./model";
type DB=Prisma.TransactionClient;
type Obj=Record<string,unknown>;
const fail=(message:string):never=>{throw new PricingError(message);};
const object=(value:unknown):Obj=>value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Obj:fail("Formato inválido.");
const field=(v:unknown, label:string, max=100):string=>typeof v==="string"&&v.length<=max?v:fail(label+": formato inválido.");
const str=(o:Obj,k:string,max=100)=>field(o[k],k,max);
const list=(v:unknown,max=250):unknown[]=>Array.isArray(v)&&v.length<=max?v:fail("Lista inválida ou extensa demais.");
const required=(v:unknown,label:string,max=100):string=>{const s=field(v,label,max).trim();return s||fail(label+": obrigatório.");};
const rev=(n:unknown)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<2147483647?n:fail("Revisão inválida.");
const money=(o:Obj,k:string)=>str(o,k,24);
const json=(value:unknown)=>value as Prisma.InputJsonValue;
const currentMonth=()=>agendaDateKey(new Date()).slice(0,7);
const validMonth=(v:string)=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
function periodBounds(period:string){
  if(!validMonth(period))fail("Competência inválida.");
  const [year,month]=period.split("-").map(Number);
  const next=new Date(Date.UTC(year,month,1)).toISOString().slice(0,7);
  return {start:new Date(period+"-01T00:00:00-03:00"),end:new Date(next+"-01T00:00:00-03:00"),days:new Date(Date.UTC(year,month,0)).getUTCDate()};
}
const errorMessage=(e:unknown)=>e instanceof PricingError?e.message:"Não foi possível verificar os dados de precificação.";
const rounding=(v:unknown):SheetConfig["rounding"]=>["CENT","REAL","90","99","5","10"].includes(String(v))?v as SheetConfig["rounding"]:fail("Arredondamento inválido.");
export function parseProfile(value:unknown):CostProfile{
  const o=object(value);
  const expenseIds=list(o.expenseIds,500).map(x=>required(x,"Despesa"));
  if(new Set(expenseIds).size!==expenseIds.length)fail("Despesa duplicada.");
  const manualCosts=list(o.manualCosts,100).map(x=>{const a=object(x);return {name:required(a.name,"Nome da despesa",120),category:required(a.category,"Categoria",100),amount:money(a,"amount")};});
  if(new Set(manualCosts.map(x=>x.name.toLowerCase())).size!==manualCosts.length)fail("Despesa manual duplicada.");
  const professionals=list(o.professionals).map(x=>{const a=object(x);return {id:required(a.id,"Profissional"),netMinutes:money(a,"netMinutes")};});
  if(new Set(professionals.map(x=>x.id)).size!==professionals.length)fail("Profissional duplicado.");
  return {expenseIds,manualCosts,professionals,occupancy:money(o,"occupancy"),chairMinutes:money(o,"chairMinutes"),reservedPercent:money(o,"reservedPercent"),confirmed:o.confirmed===true};
}
export function parseSheet(value:unknown):SheetConfig{
  const o=object(value);
  const materials=list(o.materials,100).map(x=>{const a=object(x);return {productId:required(a.productId,"Insumo"),packQuantity:money(a,"packQuantity"),packUnit:str(a,"packUnit",10),usedQuantity:money(a,"usedQuantity"),usedUnit:str(a,"usedUnit",10),waste:money(a,"waste")};});
  if(new Set(materials.map(m=>m.productId)).size!==materials.length)fail("Insumo duplicado.");
  if(o.commissionBasis!=="GROSS"&&o.commissionBasis!=="AFTER_PREVIOUS")fail("Base de comissão inválida.");
  return {materials,noMaterials:o.noMaterials===true,preparation:money(o,"preparation"),cleaning:money(o,"cleaning"),
    laborCost:money(o,"laborCost"),fixedCommission:money(o,"fixedCommission"),commission:money(o,"commission"),commissionBasis:o.commissionBasis as SheetConfig["commissionBasis"],
    tax:money(o,"tax"),fee:money(o,"fee"),fixedFee:money(o,"fixedFee"),otherVariableCost:money(o,"otherVariableCost"),minMargin:money(o,"minMargin"),
    targetMargin:money(o,"targetMargin"),volume:money(o,"volume"),rounding:rounding(o.rounding),confirmed:o.confirmed===true};
}
function parseBasket(value:unknown):BasketConfig{
  const o=object(value),policy=o.policy;
  if(!["CONSERVATIVE","BALANCED","BALANCED_MIN","AGGRESSIVE"].includes(String(policy)))fail("Política inválida.");
  const items=list(o.items,100).map(x=>{const a=object(x);return {serviceId:required(a.serviceId,"Serviço"),average:money(a,"average"),maximum:money(a,"maximum"),conservative:money(a,"conservative"),stress:money(a,"stress"),commissionPerUse:money(a,"commissionPerUse")};});
  if(new Set(items.map(i=>i.serviceId)).size!==items.length)fail("Serviço duplicado.");
  return {planId:str(o,"planId"),name:str(o,"name",120),price:money(o,"price"),additional:money(o,"additional"),reserve:money(o,"reserve"),commission:money(o,"commission"),tax:money(o,"tax"),fee:money(o,"fee"),fixedFee:money(o,"fixedFee"),minMargin:money(o,"minMargin"),targetMargin:money(o,"targetMargin"),volume:money(o,"volume"),rounding:rounding(o.rounding),policy:policy as BasketConfig["policy"],unlimited:o.unlimited===true,items};
}
export async function pricingActor(tenant:string){
  const code=required(tenant,"Empresa").toUpperCase();
  const viewer=await requireTenantAccess(code);
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:code},select:{id:true,status:true,accessReleased:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased)fail("Empresa indisponível.");
  if(viewer.type==="TENANT"&&(viewer.role!=="OWNER"||viewer.barberShopId!==shop!.id))fail("Acesso não autorizado.");
  return {shopId:shop!.id,actor:viewer.email,userId:viewer.type==="TENANT"?viewer.userId:null,canEdit:viewer.type==="TENANT"&&viewer.role==="OWNER"};
}
type Actor=Awaited<ReturnType<typeof pricingActor>>;
async function authorizedUnit(db:DB,shopId:string,unitId:string){
  const unit=await db.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shopId,active:true},select:{id:true,name:true}});
  return unit??fail("Unidade inválida ou não autorizada.");
}
async function catalog(db:DB,shopId:string,unitId:string,period:string){
  await authorizedUnit(db,shopId,unitId);
  const {start,end,days}=periodBounds(period);
  const [shop,services,products,professionals,expenses,profile,sheets,bookings,planSnapshots]=await Promise.all([
    db.barberShop.findUniqueOrThrow({where:{id:shopId},select:{enabledFeatures:true}}),
    db.service.findMany({where:{barberShopId:shopId,active:true},select:{id:true,name:true,price:true,durationMinutes:true,updatedAt:true},orderBy:{name:"asc"},take:1001}),
    db.product.findMany({where:{barberShopId:shopId,active:true},select:{id:true,name:true,sku:true,costPrice:true,salePrice:true,updatedAt:true},orderBy:{name:"asc"},take:2001}),
    db.shopUser.findMany({where:{barberShopId:shopId,active:true,OR:[{unitId},{unitId:null}],role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true,name:true,unitId:true},orderBy:{name:"asc"},take:251}),
    db.financialEntry.findMany({where:{barberShopId:shopId,unitId,type:"PAYABLE",status:{not:"CANCELED"},OR:[{dueDate:{gte:start,lt:end}},{dueDate:null,createdAt:{gte:start,lt:end}}]},select:{id:true,category:true,description:true,amount:true,status:true,updatedAt:true},orderBy:{dueDate:"asc"},take:2001}),
    db.pricingProfile.findUnique({where:{barberShopId_unitId_period:{barberShopId:shopId,unitId,period}}}),
    db.pricingSheet.findMany({where:{barberShopId:shopId,unitId},take:1001}),
    db.appointment.findMany({where:{barberShopId:shopId,unitId,status:"COMPLETED",startsAt:{gte:start,lt:end}},select:{id:true,serviceId:true,startsAt:true,endsAt:true},take:20001}),
    db.pricingSnapshot.findMany({where:{barberShopId:shopId,unitId,entityType:"PLAN",kind:"SIMULATION"},select:{entityId:true,inputs:true},orderBy:[{createdAt:"desc"},{id:"desc"}],take:500}),
  ]);
  if(services.length>1000||products.length>2000||professionals.length>250||expenses.length>2000||sheets.length>1000||bookings.length>20000)fail("Volume de dados excede a capacidade desta consulta. Consulte o suporte.");
  const workspace=readWorkspace(shop.enabledFeatures);
  return {services,products,professionals,expenses,profile,sheets,bookings,workspace,days,period,planSnapshots,unitId};
}
type Catalog=Awaited<ReturnType<typeof catalog>>;
function resolveProfile(config:CostProfile,c:Catalog){
  if(!config.confirmed)fail("Confirme a classificação dos custos e a capacidade líquida.");
  const expenses=config.expenseIds.map(id=>c.expenses.find(e=>e.id===id)??fail("Despesa importada indisponível nesta competência/unidade."));
  const names=new Set(expenses.map(e=>e.description.trim().toLowerCase()));
  if(config.manualCosts.some(e=>names.has(e.name.trim().toLowerCase())))fail("Uma despesa manual repete uma despesa importada.");
  for(const p of config.professionals){
    if(!c.professionals.some(u=>u.id===p.id))fail("Profissional não autorizado nesta unidade.");
    if(decimal(p.netMinutes,"Minutos disponíveis",String(c.days*24*60),0).lt(0))fail("Minutos inválidos.");
  }
  decimal(config.reservedPercent,"Reserva para planos","100");
  const fixed=[...expenses.map(e=>e.amount),...config.manualCosts.map(e=>decimal(e.amount,"Custo manual"))].reduce((a,b)=>a.plus(b),new Prisma.Decimal(0));
  const capacity=productiveCapacity({fixedCost:fixed.toFixed(),occupancy:config.occupancy,professionals:config.professionals,chairMinutes:config.chairMinutes});
  return {capacity,sourceExpenses:expenses.map(e=>({...e,amount:e.amount.toFixed(),updatedAt:e.updatedAt.toISOString()})),config};
}
function profileFor(c:Catalog){
  if(!c.profile)fail("Configure os custos e a capacidade da competência primeiro.");
  return resolveProfile(parseProfile(c.profile!.config),c);
}
function validateMaterials(config:SheetConfig,c:Catalog){
  for(const m of config.materials)if(!c.products.some(p=>p.id===m.productId))fail("Insumo não autorizado ou inativo.");
}
function evaluateService(c:Catalog,serviceId:string,config:SheetConfig,price?:string){
  const service=c.services.find(s=>s.id===serviceId)??fail("Serviço não autorizado ou inativo.");
  if(!config.confirmed)fail("Confirme os parâmetros e a ausência de dupla contabilização.");
  validateMaterials(config,c);
  if(config.materials.length===0&&!config.noMaterials)fail("Informe os insumos ou confirme que este serviço não os consome.");
  if(config.materials.length>0&&config.noMaterials)fail("Configuração de insumos contraditória.");
  const profile=profileFor(c);
  const materials=config.materials.map(m=>{
    const product=c.products.find(p=>p.id===m.productId)!;
    return {...m,name:product.name,price:product.costPrice.toFixed(),updatedAt:product.updatedAt.toISOString(),
      ...materialCost({...m,price:product.costPrice.gt(0)?product.costPrice.toFixed():null})};
  });
  const execution=String(effectiveServiceMinutes(service.durationMinutes,c.workspace.serviceCatalogSettings[service.id]));
  const deductions:Deduction[]=[{name:"Impostos",rate:config.tax,basis:"GROSS"},{name:"Taxas",rate:config.fee,basis:"GROSS"},{name:"Comissão",rate:config.commission,basis:config.commissionBasis}];
  const inputs={...config,operationPerMinute:profile.capacity.perMinute,execution,price:price??service.price.toFixed(),materialCosts:materials.map(m=>m.cost),deductions};
  const result=servicePrice(inputs);
  return {result,inputs:{...inputs,materials,profile,service:{id:service.id,name:service.name,price:service.price.toFixed(),updatedAt:service.updatedAt.toISOString()}}};
}
function evaluateBasket(c:Catalog,kind:"PLAN"|"PACKAGE",config:BasketConfig){
  const plan=kind==="PLAN"?c.workspace.clubPlans.find(p=>p.id===config.planId&&p.active)??fail("Plano não autorizado ou inativo."):null;
  if(kind==="PACKAGE"&&!config.name.trim())fail("Informe o nome do pacote.");
  // Plan assumptions are explicit, not the contract; never change the benefits or monthly charge here.
  if(plan&&Boolean(plan.visitsPerMonth===null)!==config.unlimited)fail("A modalidade deve corresponder ao plano cadastrado.");
  const inputs=config.items.map(i=>{
    const sheet=c.sheets.find(s=>s.serviceId===i.serviceId)??fail("Todos os serviços precisam de ficha financeira salva.");
    const serviceConfig=parseSheet(sheet.config);
    const evaluated=evaluateService(c,i.serviceId,serviceConfig);
    // Service-specific sale fees and avulso commissions must not be charged again.
    const avulso=decimal(serviceConfig.fixedCommission,"Comissão avulsa").plus(decimal(serviceConfig.fixedFee,"Taxa avulsa"));
    return {item:{cost:decimal(evaluated.result.baseCost,"Custo").minus(avulso).toFixed(),variableCost:decimal(evaluated.result.variableCost,"Custo variável").minus(avulso).toFixed(),minutes:evaluated.result.minutes,
      retail:evaluated.result.price,commissionPerUse:i.commissionPerUse,average:kind==="PACKAGE"?i.maximum:i.average,
      maximum:kind==="PLAN"&&config.unlimited?null:i.maximum,stress:kind==="PLAN"&&config.unlimited?i.stress:null,conservative:kind==="PLAN"&&config.unlimited?i.conservative:null},snapshot:evaluated.inputs};
  });
  // Import costs only, do not apply the service's gross transaction deductions a second time.
  const additional=decimal(config.additional,"Custos adicionais").plus(decimal(config.fixedFee,"Taxa fixa")).toFixed();
  const deduct:Deduction[]=[{name:"Impostos",rate:config.tax,basis:"GROSS"},{name:"Taxas",rate:config.fee,basis:"GROSS"},{name:"Comissão da venda",rate:config.commission,basis:"GROSS"}];
  const basket={...config,price:config.price,additional,deductions:deduct,items:inputs.map(i=>i.item)};
  const result=kind==="PLAN"?planPrice(basket):packagePrice(basket);
  return {result,inputs:{period:c.period,config,items:inputs,plan:plan?{id:plan.id,name:plan.name,monthlyAmount:String(plan.monthlyAmount),visitsPerMonth:plan.visitsPerMonth,serviceBenefits:plan.serviceBenefits??[]}:null},name:plan?.name??config.name};
}
function buildBasket(c:Catalog,kind:"PLAN"|"PACKAGE",config:BasketConfig){
  const evaluated=evaluateBasket(c,kind,config);
  let capacity:null|ReturnType<typeof planCapacity>=null,stressCapacity:null|ReturnType<typeof planCapacity>=null;
  let capacityNote:string|null=null;
  if(kind==="PLAN"){
    try{
      const p=profileFor(c);
      const current=evaluated.result as ReturnType<typeof planPrice>;
      if(decimal(current.expected.minutes,"Tempo por assinante").eq(0))fail("Utilização esperada igual a zero: limite de capacidade indefinido.");
      if(c.workspace.clubMembers.some(m=>m.status==="ACTIVE"&&!m.unitId))fail("Há assinantes ativos sem unidade atribuída.");
      const commitments:{members:string;minutesEach:string}[]=[],stress:{members:string;minutesEach:string}[]=[];
      for(const plan of c.workspace.clubPlans.filter(p=>p.active)){
        const active=c.workspace.clubMembers.filter(m=>m.planId===plan.id&&m.status==="ACTIVE"&&m.unitId===c.unitId).length;
        if(plan.id===config.planId){
          const members=Prisma.Decimal.max(active,decimal(config.volume,"Assinantes","99999999",0)).toFixed();
          commitments.push({members,minutesEach:current.expected.minutes});stress.push({members,minutesEach:current.integral.minutes});continue;
        }
        if(!active)continue;
        const saved=c.planSnapshots.find(s=>s.entityId===plan.id);
        if(!saved)fail("Calcule e salve o cenário do plano "+plan.name+" para incluir toda a demanda.");
        const otherConfig=parseBasket(object(saved!.inputs).config);
        const other=evaluateBasket(c,"PLAN",otherConfig).result as ReturnType<typeof planPrice>;
        commitments.push({members:String(active),minutesEach:other.expected.minutes});stress.push({members:String(active),minutesEach:other.integral.minutes});
      }
      capacity=planCapacity(p.capacity.productiveMinutes,p.config.reservedPercent,commitments,current.expected.minutes);
      if(decimal(current.integral.minutes,"Tempo integral").gt(0))stressCapacity=planCapacity(p.capacity.productiveMinutes,p.config.reservedPercent,stress,current.integral.minutes);
      capacityNote="Estimativa conjunta dos planos ativos da unidade; não considera disponibilidade por horário de pico.";
    }catch(e){capacity=null;stressCapacity=null;capacityNote=errorMessage(e);}
  }
  return {...evaluated,capacity,stressCapacity,capacityNote};
}
export async function loadPricingData(actor:Actor,unitId:string,period:string):Promise<PricingData>{
  const units=await prisma.barberShopUnit.findMany({where:{barberShopId:actor.shopId,active:true},select:{id:true,name:true},orderBy:{name:"asc"}});
  if(!unitId)unitId=units[0]?.id??fail("Cadastre uma unidade para iniciar.");
  if(!period)period=currentMonth();
  const c=await catalog(prisma,actor.shopId,unitId,period);
  let profile:PricingData["profile"]=null;
  if(c.profile){
    const config=parseProfile(c.profile.config);
    try{profile={config,revision:c.profile.revision,capacity:resolveProfile(config,c).capacity,error:null};}catch(e){profile={config,revision:c.profile.revision,capacity:null,error:errorMessage(e)};}
  }
  const counts=new Map<string,number>();
  let completedMinutes=0;
  for(const a of c.bookings){if(a.serviceId)counts.set(a.serviceId,(counts.get(a.serviceId)??0)+1);if(a.endsAt)completedMinutes+=Math.max(0,(a.endsAt.getTime()-a.startsAt.getTime())/60000);}
  const services=c.services.map(s=>{
    const sheet=c.sheets.find(f=>f.serviceId===s.id);
    const base={id:s.id,name:s.name,price:s.price.toFixed(2),duration:effectiveServiceMinutes(s.durationMinutes,c.workspace.serviceCatalogSettings[s.id]),category:c.workspace.serviceCatalogSettings[s.id]?.category??"",updatedAt:s.updatedAt.toISOString(),completed:counts.get(s.id)??0,sheet:null,result:null,error:null};
    if(!sheet)return {...base,error:"Ficha financeira ainda não cadastrada."};
    const config=parseSheet(sheet.config),entry={...base,sheet:{config,revision:sheet.revision,updatedAt:sheet.updatedAt.toISOString()}};
    try{return {...entry,result:evaluateService(c,s.id,config).result};}catch(e){return {...entry,error:errorMessage(e)};}
  });
  const {start,end}=periodBounds(period);
  const [closed,clubPaid]=await Promise.all([
    prisma.serviceCommand.aggregate({where:{barberShopId:actor.shopId,unitId,status:"CLOSED",closedAt:{gte:start,lt:end}},_sum:{total:true},_count:{_all:true}}),
    prisma.financialEntry.aggregate({where:{barberShopId:actor.shopId,unitId,type:"RECEIVABLE",status:"PAID",category:"Clube de assinaturas",paidAt:{gte:start,lt:end}},_sum:{amount:true}}),
  ]);
  const history=await prisma.pricingSnapshot.findMany({where:{barberShopId:actor.shopId,unitId},orderBy:[{createdAt:"desc"},{id:"desc"}],take:50,select:{id:true,entityType:true,kind:true,name:true,actor:true,createdAt:true,inputs:true,outputs:true}});
  return {unitId,period,units,canEdit:actor.canEdit,products:c.products.map(p=>({id:p.id,name:p.name,sku:p.sku,cost:p.costPrice.toFixed(2),salePrice:p.salePrice.toFixed(2),updatedAt:p.updatedAt.toISOString()})),professionals:c.professionals.map(p=>({id:p.id,name:p.name,suggestedMinutes:estimateScheduledMinutes({period,professionalId:p.id,unitId,profile:c.workspace.professionalProfiles[p.id],blocks:c.workspace.agendaBlocks,unitHours:unitHours(c.workspace,unitId),assignedUnit:p.unitId,timezone:c.workspace.businessTimeZone})})),
    expenses:c.expenses.map(e=>({id:e.id,category:e.category,description:e.description,amount:e.amount.toFixed(2),status:e.status})),profile,services,
    plans:c.workspace.clubPlans.filter(p=>p.active).map(p=>{
      const base={id:p.id,name:p.name,price:String(p.monthlyAmount),visits:p.visitsPerMonth,unlimited:p.visitsPerMonth===null,benefits:p.serviceBenefits??[],
        activeMembers:c.workspace.clubMembers.filter(m=>m.planId===p.id&&m.status==="ACTIVE"&&m.unitId===unitId).length,
        unassignedMembers:c.workspace.clubMembers.filter(m=>m.planId===p.id&&m.status==="ACTIVE"&&!m.unitId).length,savedConfig:null,assessment:null,error:null};
      const saved=c.planSnapshots.find(s=>s.entityId===p.id);
      if(!saved)return {...base,error:"Plano ainda não possui cenário salvo."};
      try{
        const savedConfig=parseBasket(object(saved.inputs).config);
        // Re-evaluate assumptions at current official catalog price, not the simulated price.
        const assessment=evaluateBasket(c,"PLAN",{...savedConfig,price:String(p.monthlyAmount)}).result as ReturnType<typeof planPrice>;
        return {...base,savedConfig,assessment};
      }catch(e){return {...base,error:errorMessage(e)};}
    }),
    completedMinutes:String(completedMinutes),actuals:{closedCommands:closed._count._all,closedCommandRevenue:closed._sum.total?.toFixed(2)??"0.00",clubPaidGross:clubPaid._sum.amount?.toFixed(2)??"0.00"},history:history.map(h=>({...h,createdAt:h.createdAt.toISOString()}))};
}
async function snapshot(db:DB,actor:Actor,unitId:string,entityType:string,entityId:string,kind:string,name:string,inputs:unknown,outputs:unknown){
  return db.pricingSnapshot.create({data:{barberShopId:actor.shopId,unitId,entityType,entityId,kind,name,engineVersion:ENGINE_VERSION,inputs:json(inputs),outputs:json(outputs),actor:actor.actor},select:{id:true}});
}
export async function executePricing(actor:Actor,raw:unknown){
  if(!actor.canEdit)fail("Somente o proprietário da barbearia pode alterar ou simular parâmetros.");
  const body=object(raw), action=str(body,"action"), unitId=required(body.unitId,"Unidade"),period=required(body.period,"Competência",7);
  if(!validMonth(period))fail("Competência inválida.");
  return prisma.$transaction(async tx=>{
    // Recheck the live user in the transaction; don't trust a stale role claim.
    const owner=await tx.shopUser.findFirst({where:{id:actor.userId??"",barberShopId:actor.shopId,role:"OWNER",active:true,barberShop:{status:"APPROVED",accessReleased:true}},select:{id:true}});
    if(!owner)fail("Acesso não autorizado.");
    const c=await catalog(tx,actor.shopId,unitId,period);
    if(action==="profile-preview"||action==="profile-save"){
      const config=parseProfile(body.config),result=resolveProfile(config,c);
      if(action==="profile-save"){
        const revision=rev(body.revision);
        if((c.profile?.revision??0)!==revision)fail("A configuração foi alterada. Recarregue a página.");
        if(c.profile){
          const updated=await tx.pricingProfile.updateMany({where:{id:c.profile.id,barberShopId:actor.shopId,unitId,revision},data:{config:json(config),revision:{increment:1},updatedBy:actor.actor}});
          if(updated.count!==1)fail("Configuração alterada simultaneamente.");
        }else await tx.pricingProfile.create({data:{barberShopId:actor.shopId,unitId,period,config:json(config),updatedBy:actor.actor}});
        await snapshot(tx,actor,unitId,"PROFILE",period,"PROFILE_SAVED","Custos e capacidade",result,result.capacity);
      }
      return result.capacity;
    }
    if(action==="plan-preview"||action==="plan-save"||action==="package-preview"||action==="package-save"){
      const kind=action.startsWith("plan")?"PLAN":"PACKAGE",config=parseBasket(body.config),result=buildBasket(c,kind,config);
      if(action.endsWith("save"))await snapshot(tx,actor,unitId,kind,config.planId||"PACKAGE_SCENARIO","SIMULATION",result.name,result.inputs,{result:result.result,capacity:result.capacity,stressCapacity:result.stressCapacity,capacityNote:result.capacityNote});
      return {result:result.result,capacity:result.capacity,stressCapacity:result.stressCapacity,capacityNote:result.capacityNote};
    }
    const serviceId=required(body.serviceId,"Serviço");
    const service=c.services.find(s=>s.id===serviceId)??fail("Serviço inválido.");
    const sheet=c.sheets.find(s=>s.serviceId===serviceId);
    if(action==="service-preview"||action==="service-draft"||action==="service-save"||action==="service-simulation"){
      const config=parseSheet(body.config);
      validateMaterials(config,c);
      if(action==="service-draft"||action==="service-save"){
        const revision=rev(body.revision);
        if((sheet?.revision??0)!==revision)fail("Ficha alterada. Recarregue a página.");
        if(action==="service-save")evaluateService(c,serviceId,config);
        if(sheet){
          const updated=await tx.pricingSheet.updateMany({where:{id:sheet.id,barberShopId:actor.shopId,unitId,revision},data:{config:json(config),revision:{increment:1},updatedBy:actor.actor}});
          if(updated.count!==1)fail("Ficha alterada simultaneamente.");
        }else await tx.pricingSheet.create({data:{barberShopId:actor.shopId,unitId,serviceId,config:json(config),updatedBy:actor.actor}});
        if(action==="service-draft"){
          await snapshot(tx,actor,unitId,"SERVICE",serviceId,"DRAFT",service.name,{config},{status:"NAO_ANALISADO"});
          return {draft:true};
        }
      }
      const price=body.price===undefined?undefined:field(body.price,"Preço simulado",24);
      if(action==="service-save"&&price!==undefined)fail("A ficha usa o preço oficial; use a simulação independente.");
      const evaluated=evaluateService(c,serviceId,config,price);
      if(action!=="service-preview"){
        const name=action==="service-simulation"?required(body.name,"Nome do cenário",120):service.name;
        await snapshot(tx,actor,unitId,"SERVICE",serviceId,action==="service-save"?"SHEET_SAVED":"SIMULATION",name,evaluated.inputs,evaluated.result);
      }
      return evaluated.result;
    }
    if(action==="service-approve"){
      if(body.confirm!==true||period!==currentMonth())fail("Confirme o reajuste e utilize a competência atual.");
      if(!sheet||rev(body.revision)!==sheet.revision||str(body,"expectedUpdatedAt")!==service.updatedAt.toISOString())fail("Preço ou ficha alterados. Atualize antes de aprovar.");
      const reason=required(body.reason,"Motivo",300);
      const newPrice=decimal(body.price,"Novo preço","99999999.99",2);
      if(newPrice.lte(0))fail("Preço deve ser positivo.");
      // Legacy single-service appointments may not have a booked-price snapshot.
      // Never retroactively infer what a client was quoted from today's catalog.
      const pending=await tx.appointment.findMany({where:{barberShopId:actor.shopId,serviceId,status:{in:["SCHEDULED","CONFIRMED","CHECKED_IN","IN_SERVICE"]},command:{is:null}},select:{id:true},take:10001});
      if(pending.length>10000||pending.some(a=>!c.workspace.bookedServices.some(b=>b.appointmentId===a.id&&b.services.some(s=>s.id===serviceId))))fail("Há agendamentos em aberto sem preço registrado. Regularize os agendamentos antes de reajustar, para não alterar condições já acordadas.");
      const units=await tx.barberShopUnit.findMany({where:{barberShopId:actor.shopId,active:true},select:{id:true}});
      const evidence=[];
      for(const unit of units){
        const scoped=unit.id===unitId?c:await catalog(tx,actor.shopId,unit.id,period);
        const local=scoped.sheets.find(s=>s.serviceId===serviceId)??fail("Existe uma filial sem ficha financeira. O preço do serviço é global.");
        const cfg=parseSheet(local.config);
        const previous=evaluateService(scoped,serviceId,cfg),next=evaluateService(scoped,serviceId,cfg,newPrice.toFixed(2));
        if(next.result.belowMinimum||next.result.commercialMinimum===null||newPrice.lt(next.result.commercialMinimum))fail("Novo preço abaixo da margem mínima de uma unidade ou meta inviável.");
        evidence.push({unitId:unit.id,previous,next});
      }
      const update=await tx.service.updateMany({where:{id:serviceId,barberShopId:actor.shopId,active:true,updatedAt:service.updatedAt},data:{price:newPrice}});
      if(update.count!==1)fail("O cadastro do serviço mudou durante a aprovação.");
      for(const row of evidence)await snapshot(tx,actor,row.unitId,"SERVICE",serviceId,"PRICE_APPROVED",service.name,{reason,previous:row.previous.inputs,next:row.next.inputs},{previous:row.previous.result,next:row.next.result});
      await tx.adminAuditLog.create({data:{barberShopId:actor.shopId,adminEmail:actor.actor,action:"PRICING_SERVICE_APPROVED",details:json({serviceId,reason,previousPrice:service.price.toFixed(2),newPrice:newPrice.toFixed(2),unitIds:units.map(u=>u.id)})}});
      return {approved:true,price:newPrice.toFixed(2)};
    }
    return fail("Ação desconhecida.");
  },{isolationLevel:"Serializable",timeout:20000});
}
