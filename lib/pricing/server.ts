import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { randomUUID, createHash } from "node:crypto";
import { canViewPricing, permissionsForRole, type StaffPermission } from "@/lib/role-permissions";
import { readWorkspace, writeWorkspace } from "@/lib/erp-workspace";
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
async function liveRights(db:DB,shopId:string,userId:string){
  const user=await db.shopUser.findFirst({where:{id:userId,barberShopId:shopId,active:true,barberShop:{status:"APPROVED",accessReleased:true}},select:{role:true,unitId:true,barberShop:{select:{enabledFeatures:true}}}});
  if(!user) return fail("Acesso não autorizado.");
  const permissions=readWorkspace(user.barberShop.enabledFeatures).rolePermissions;
  if(!canViewPricing(user.role,permissions))fail("Acesso não autorizado à precificação, custos e margens.");
  if(user.role!=="OWNER"&&!user.unitId)fail("Vincule o acesso a uma unidade.");
  return {rights:permissionsForRole(user.role,permissions),scope:user.role==="OWNER"?null:user.unitId,owner:user.role==="OWNER"};
}
export async function pricingActor(tenant:string){
  const code=required(tenant,"Empresa").toUpperCase();
  const viewer=await requireTenantAccess(code);
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:code},select:{id:true,status:true,accessReleased:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased)fail("Empresa indisponível.");
  if(viewer.type==="TENANT"&&viewer.barberShopId!==shop!.id)fail("Acesso não autorizado.");
  const access=viewer.type==="TENANT"?await liveRights(prisma,shop!.id,viewer.userId):{rights:["VIEW_PRICING","VIEW_PRICING_COSTS","VIEW_PRICING_MARGINS","VIEW_PRICING_HISTORY","EXPORT_PRICING"] as StaffPermission[],scope:null,owner:false};
  return {shopId:shop!.id,actor:viewer.email,userId:viewer.type==="TENANT"?viewer.userId:null,canEdit:viewer.type==="TENANT",...access};
}
type Actor=Awaited<ReturnType<typeof pricingActor>>;
const actionRights:Record<string,StaffPermission>={
  "profile-preview":"EDIT_PRICING_COSTS","profile-save":"EDIT_PRICING_COSTS",
  "service-draft":"EDIT_PRICING_SHEETS","service-save":"EDIT_PRICING_SHEETS","service-preview":"SIMULATE_PRICING","service-simulation":"SIMULATE_PRICING","scenario-preview":"SIMULATE_PRICING","scenario-save":"SIMULATE_PRICING",
  "plan-preview":"SIMULATE_PRICING","plan-save":"SIMULATE_PRICING","package-preview":"SIMULATE_PRICING","package-save":"SIMULATE_PRICING",
  "service-approve":"APPROVE_PRICING_SERVICE","plan-approve":"APPROVE_PRICING_PLAN","package-approve":"APPROVE_PRICING_PACKAGE","alert-ack":"MANAGE_PRICING_ALERTS",
};
async function authorizedUnit(db:DB,shopId:string,unitId:string){
  const unit=await db.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shopId,active:true},select:{id:true,name:true}});
  return unit??fail("Unidade inválida ou não autorizada.");
}
async function catalog(db:DB,shopId:string,unitId:string,period:string){
  await authorizedUnit(db,shopId,unitId);
  const {start,end,days}=periodBounds(period);
  const [shop,services,products,professionals,expenses,profile,sheets,bookings,planSnapshots,packageSnapshots,alertSnapshots]=await Promise.all([
    db.barberShop.findUniqueOrThrow({where:{id:shopId},select:{enabledFeatures:true}}),
    db.service.findMany({where:{barberShopId:shopId,active:true},select:{id:true,name:true,price:true,durationMinutes:true,updatedAt:true},orderBy:{name:"asc"},take:1001}),
    db.product.findMany({where:{barberShopId:shopId,active:true},select:{id:true,name:true,sku:true,costPrice:true,salePrice:true,updatedAt:true},orderBy:{name:"asc"},take:2001}),
    db.shopUser.findMany({where:{barberShopId:shopId,active:true,OR:[{unitId},{unitId:null}],role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true,name:true,unitId:true},orderBy:{name:"asc"},take:251}),
    db.financialEntry.findMany({where:{barberShopId:shopId,unitId,type:"PAYABLE",status:{not:"CANCELED"},OR:[{dueDate:{gte:start,lt:end}},{dueDate:null,createdAt:{gte:start,lt:end}}]},select:{id:true,category:true,description:true,amount:true,status:true,updatedAt:true},orderBy:{dueDate:"asc"},take:2001}),
    db.pricingProfile.findUnique({where:{barberShopId_unitId_period:{barberShopId:shopId,unitId,period}}}),
    db.pricingSheet.findMany({where:{barberShopId:shopId,unitId},take:1001}),
    db.appointment.findMany({where:{barberShopId:shopId,unitId,status:"COMPLETED",startsAt:{gte:start,lt:end}},select:{id:true,serviceId:true,startsAt:true,endsAt:true},take:20001}),
    db.pricingSnapshot.findMany({where:{barberShopId:shopId,unitId,entityType:"PLAN",kind:"SIMULATION"},select:{entityId:true,inputs:true},orderBy:[{createdAt:"desc"},{id:"desc"}],take:500}),
    db.pricingSnapshot.findMany({where:{barberShopId:shopId,unitId,entityType:"PACKAGE",kind:"PRICE_APPROVED"},orderBy:[{createdAt:"desc"},{id:"desc"}],take:500}),
    db.pricingSnapshot.findMany({where:{barberShopId:shopId,unitId,entityType:"ALERT",kind:"ACKNOWLEDGED"},orderBy:[{createdAt:"desc"},{id:"desc"}],take:1000}),
  ]);
  if(services.length>1000||products.length>2000||professionals.length>250||expenses.length>2000||sheets.length>1000||bookings.length>20000)fail("Volume de dados excede a capacidade desta consulta. Consulte o suporte.");
  const workspace=readWorkspace(shop.enabledFeatures);
  return {services,products,professionals,expenses,profile,sheets,bookings,workspace,root:shop.enabledFeatures,days,period,planSnapshots,packageSnapshots,alertSnapshots,unitId};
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
function evaluateService(c:Catalog,serviceId:string,config:SheetConfig,price?:string,scenario?:{operationPerMinute:string;materialMultiplier:string;execution:string}){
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
  const execution=scenario?.execution??String(effectiveServiceMinutes(service.durationMinutes,c.workspace.serviceCatalogSettings[service.id]));
  const deductions:Deduction[]=[{name:"Impostos",rate:config.tax,basis:"GROSS"},{name:"Taxas",rate:config.fee,basis:"GROSS"},{name:"Comissão",rate:config.commission,basis:config.commissionBasis}];
  const inputs={...config,operationPerMinute:scenario?.operationPerMinute??profile.capacity.perMinute,execution,price:price??service.price.toFixed(),materialCosts:materials.map(m=>scenario?new Prisma.Decimal(m.cost).times(scenario.materialMultiplier).toFixed():m.cost),deductions};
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
function packageAssessments(c:Catalog):PricingData["packages"]{
  const seen=new Set<string>();
  return c.packageSnapshots.filter(s=>{if(seen.has(s.entityId))return false;seen.add(s.entityId);return true;}).map(s=>{
    const input=object(s.inputs),config=parseBasket(input.config);
    const base={id:s.entityId,name:s.name,config,validityDays:Number(input.validityDays),approvedAt:s.createdAt.toISOString(),assessment:null,error:null};
    try{return {...base,assessment:evaluateBasket(c,"PACKAGE",config).result as ReturnType<typeof packagePrice>};}catch(e){return {...base,error:errorMessage(e)};}
  });
}
function alertDiagnostics(c:Catalog):PricingData["alerts"]{
  const candidates:{id:string;name:string;severity:string;reason:string;recommendation:string;basis:unknown}[]=[];
  const add=(id:string,name:string,status:string,error:string|null,result:unknown)=>{
    if(status==="RENTAVEL")return;
    candidates.push({id,name,severity:status,reason:error??(status==="ALTO_RISCO"?"Uso integral ou de estresse deficitário.":status==="PREJUIZO"?"Preço abaixo do custo alocado.":"Margem estimada abaixo da meta."),recommendation:error?"Corrija os dados e recalcule.":status==="ALTO_RISCO"?"Revise os benefícios, preço e capacidade.":"Revise os custos e simule um preço sustentável.",basis:result});
  };
  for(const s of c.services){
    const sh=c.sheets.find(x=>x.serviceId===s.id);
    try{if(!sh)fail("Ficha financeira não cadastrada.");const result=evaluateService(c,s.id,parseSheet(sh!.config)).result;add("service:"+s.id,s.name,result.status,null,result);}
    catch(e){add("service:"+s.id,s.name,"NAO_ANALISADO",errorMessage(e),null);}
  }
  for(const p of c.workspace.clubPlans.filter(p=>p.active)){
    try{const sh=c.planSnapshots.find(x=>x.entityId===p.id);if(!sh)fail("Plano sem cenário salvo.");const config={...parseBasket(object(sh!.inputs).config),price:String(p.monthlyAmount)};const r=buildBasket(c,"PLAN",config);add("plan:"+p.id,p.name,r.result.status,null,r.result);if(r.capacity?.overCapacity||r.stressCapacity?.overCapacity)add("capacity:"+p.id,p.name,"ALTO_RISCO","Capacidade reservada insuficiente no cenário informado.",r.capacity);}
    catch(e){add("plan:"+p.id,p.name,"NAO_ANALISADO",errorMessage(e),null);}
  }
  for(const p of packageAssessments(c))add("package:"+p.id,p.name,p.assessment?.status??"NAO_ANALISADO",p.error,p.assessment);
  return candidates.map(({basis,...a})=>{
    const fingerprint=createHash("sha256").update(JSON.stringify({period:c.period,...a,basis})).digest("hex");
    return {...a,fingerprint,acknowledged:c.alertSnapshots.some(s=>s.entityId===a.id&&object(s.inputs).fingerprint===fingerprint)};
  });
}
async function analytics(actor:Actor,c:Catalog,services:PricingData["services"]):Promise<PricingData["analytics"]>{
  const {start,end}=periodBounds(c.period);
  const commands=await prisma.serviceCommand.findMany({where:{barberShopId:actor.shopId,unitId:c.unitId,status:"CLOSED",closedAt:{gte:start,lt:end}},select:{total:true,subtotal:true,items:{select:{id:true,total:true,quantity:true}},appointment:{select:{barberId:true}}},take:20001});
  if(commands.length>20000)fail("Volume de comandas excede o limite desta consulta.");
  const links=new Map(c.workspace.serviceLines.map(l=>[l.itemId,l.serviceId])),byService=new Map(services.map(s=>[s.id,s]));
  const D=Prisma.Decimal;let linked=new D(0),unlinked=new D(0),estimated=new D(0);
  const categories=new Map<string,{revenue:Prisma.Decimal;estimatedResult:Prisma.Decimal}>(),professionals=new Map<string,{revenue:Prisma.Decimal;estimatedResult:Prisma.Decimal}>();
  const group=(groups:typeof categories,name:string,revenue:Prisma.Decimal,profit:Prisma.Decimal)=>{const v=groups.get(name)??{revenue:new D(0),estimatedResult:new D(0)};groups.set(name,{revenue:v.revenue.plus(revenue),estimatedResult:v.estimatedResult.plus(profit)});};
  for(const command of commands){
    const subtotal=command.items.reduce((acc,i)=>acc.plus(i.total),new D(0));
    if(subtotal.lte(0)){unlinked=unlinked.plus(command.total);continue;}
    for(const i of command.items){
      const revenue=command.total.times(i.total).div(subtotal);const service=byService.get(links.get(i.id)??"");
      if(!service?.result||!service.sheet||revenue.lte(0)||i.quantity.lte(0)){unlinked=unlinked.plus(revenue);continue;}
      const cfg=service.sheet.config;
      // Use current costs and rules with the allocated effective sale price; never label this as historical realized profit.
      let r;try{r=evaluateService(c,service.id,cfg,revenue.div(i.quantity).toDecimalPlaces(12).toFixed()).result;}catch{unlinked=unlinked.plus(revenue);continue;}
      const profit=new D(r.profit).times(i.quantity);linked=linked.plus(revenue);estimated=estimated.plus(profit);
      group(categories,service.category||"Sem categoria",revenue,profit);
      group(professionals,c.professionals.find(p=>p.id===command.appointment?.barberId)?.name??"Sem profissional vinculado",revenue,profit);
    }
  }
  const output=(map:typeof categories)=>[...map].map(([name,v])=>({name,revenue:v.revenue.toFixed(2),estimatedResult:v.estimatedResult.toFixed(2)}));
  const mrr=c.workspace.clubMembers.filter(m=>m.status==="ACTIVE"&&m.unitId===c.unitId).reduce((acc,m)=>acc.plus(String(c.workspace.clubPlans.find(p=>p.id===m.planId)?.monthlyAmount??0)),new D(0));
  const historic=await Promise.all(Array.from({length:6},(_,i)=>{const date=new Date(start);date.setUTCMonth(date.getUTCMonth()-i);const month=date.toISOString().slice(0,7);return month;}).reverse().map(async period=>{
    const {start,end}=periodBounds(period);
    const [revenue,paidClub,expenses]=await Promise.all([
      prisma.serviceCommand.aggregate({where:{barberShopId:actor.shopId,unitId:c.unitId,status:"CLOSED",closedAt:{gte:start,lt:end}},_sum:{total:true}}),
      prisma.financialEntry.aggregate({where:{barberShopId:actor.shopId,unitId:c.unitId,status:"PAID",type:"RECEIVABLE",category:"Clube de assinaturas",paidAt:{gte:start,lt:end}},_sum:{amount:true}}),
      prisma.financialEntry.aggregate({where:{barberShopId:actor.shopId,unitId:c.unitId,status:"PAID",type:"PAYABLE",paidAt:{gte:start,lt:end}},_sum:{amount:true}})]);
    return {period,revenue:revenue._sum.total?.toFixed(2)??"0.00",paidClub:paidClub._sum.amount?.toFixed(2)??"0.00",expenses:expenses._sum.amount?.toFixed(2)??"0.00"};
  }));
  return {weightedMargin:linked.gt(0)?estimated.div(linked).times(100).toFixed(4):null,estimatedResult:estimated.toFixed(2),linkedRevenue:linked.toFixed(2),unlinkedRevenue:unlinked.toFixed(2),categories:output(categories),professionals:output(professionals),mrr:mrr.toFixed(2),historical:historic};
}
/** Existing ERP records show attendance, not reliably which entitlement was redeemed.
 * Only use completed, paid, non-refunded cycles. Count zero-attendance cycles as zero.
 */
async function observedUsage(actor:Actor,c:Catalog){
  const end=new Date(Math.min(Date.now(),periodBounds(c.period).end.getTime())),start=new Date(end.getTime()-180*86400000);
  const refunded=new Set(c.workspace.clubRefunds.filter(r=>r.status==="COMPLETED").map(r=>r.entryId));
  const cycles=c.workspace.clubCharges.filter(x=>!refunded.has(x.entryId)&&new Date(x.periodStart)>=start&&new Date(x.periodEnd)<=end&&new Date(x.periodEnd)>new Date(x.periodStart));
  const result=new Map<string,NonNullable<PricingData["plans"][number]["usage"]>>();
  if(!cycles.length||cycles.length>10000)return result;
  const payments=await prisma.financialEntry.findMany({where:{barberShopId:actor.shopId,unitId:c.unitId,id:{in:cycles.map(x=>x.entryId)},type:"RECEIVABLE",status:"PAID"},select:{id:true}});
  const paid=new Set(payments.map(x=>x.id)),eligible=cycles.filter(x=>paid.has(x.entryId));
  if(!eligible.length)return result;
  const appointments=await prisma.appointment.findMany({where:{barberShopId:actor.shopId,unitId:c.unitId,status:"COMPLETED",startsAt:{gte:start,lt:end},customerId:{in:[...new Set(eligible.map(x=>x.customerId))]}},select:{id:true,customerId:true,serviceId:true,startsAt:true},take:30001});
  if(appointments.length>30000)return result;
  const booked=new Map(c.workspace.bookedServices.map(x=>[x.appointmentId,x.services.map(s=>s.id)])),byCustomer=new Map<string,typeof appointments>();
  for(const a of appointments)if(a.customerId){const list=byCustomer.get(a.customerId)??[];list.push(a);byCustomer.set(a.customerId,list);}
  for(const plan of c.workspace.clubPlans){
    const rows=eligible.filter(x=>x.planId===plan.id),benefits=new Set((plan.serviceBenefits??[]).map(x=>x.id));
    if(!rows.length||!benefits.size)continue;
    const serviceCounts=new Map<string,number>(),counts:number[]=[];
    for(const row of rows){
      let count=0;for(const a of byCustomer.get(row.customerId)??[]){
        if(a.startsAt<new Date(row.periodStart)||a.startsAt>=new Date(row.periodEnd))continue;
        for(const id of booked.get(a.id)??(a.serviceId?[a.serviceId]:[]))if(benefits.has(id)){count++;serviceCounts.set(id,(serviceCounts.get(id)??0)+1);}
      }counts.push(count);
    }
    counts.sort((a,b)=>a-b);
    const percentile=(p:number)=>String(counts[Math.max(0,Math.ceil(counts.length*p)-1)]);
    const median=counts.length%2?counts[(counts.length-1)/2]:(counts[counts.length/2-1]+counts[counts.length/2])/2;
    result.set(plan.id,{sample:counts.length,mean:(counts.reduce((a,b)=>a+b,0)/counts.length).toFixed(2),median:String(median),p90:percentile(.9),p95:percentile(.95),byService:[...benefits].map(id=>({id,mean:((serviceCounts.get(id)??0)/counts.length).toFixed(2)}))});
  }return result;
}
export async function loadPricingData(actor:Actor,unitId:string,period:string):Promise<PricingData>{
  const units=await prisma.barberShopUnit.findMany({where:{barberShopId:actor.shopId,active:true,...(actor.scope?{id:actor.scope}:{})},select:{id:true,name:true},orderBy:{name:"asc"}});
  if(!unitId)unitId=units[0]?.id??fail("Cadastre uma unidade para iniciar.");
  if(actor.scope&&unitId!==actor.scope)fail("Unidade não autorizada.");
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
  const usage=await observedUsage(actor,c);
  const history=actor.rights.includes("VIEW_PRICING_HISTORY")?await prisma.pricingSnapshot.findMany({where:{barberShopId:actor.shopId,unitId},orderBy:[{createdAt:"desc"},{id:"desc"}],take:50,select:{id:true,entityType:true,kind:true,name:true,actor:true,createdAt:true,inputs:true,outputs:true}}):[];
  return {unitId,period,units,canEdit:actor.canEdit,rights:actor.rights,owner:actor.owner,products:c.products.map(p=>({id:p.id,name:p.name,sku:p.sku,cost:p.costPrice.toFixed(2),salePrice:p.salePrice.toFixed(2),updatedAt:p.updatedAt.toISOString()})),professionals:c.professionals.map(p=>({id:p.id,name:p.name,suggestedMinutes:estimateScheduledMinutes({period,professionalId:p.id,unitId,profile:c.workspace.professionalProfiles[p.id],blocks:c.workspace.agendaBlocks,unitHours:unitHours(c.workspace,unitId),assignedUnit:p.unitId,timezone:c.workspace.businessTimeZone})})),
    expenses:c.expenses.map(e=>({id:e.id,category:e.category,description:e.description,amount:e.amount.toFixed(2),status:e.status})),profile,services,
    plans:c.workspace.clubPlans.filter(p=>p.active).map(p=>{
      const base={id:p.id,name:p.name,price:String(p.monthlyAmount),visits:p.visitsPerMonth,unlimited:p.visitsPerMonth===null,superseded:Boolean(p.pricingSupersededBy),usage:usage.get(p.id)??null,benefits:p.serviceBenefits??[],
        activeMembers:c.workspace.clubMembers.filter(m=>m.planId===p.id&&m.status==="ACTIVE"&&m.unitId===unitId).length,
        unassignedMembers:actor.scope?0:c.workspace.clubMembers.filter(m=>m.planId===p.id&&m.status==="ACTIVE"&&!m.unitId).length,savedConfig:null,assessment:null,error:null};
      const saved=c.planSnapshots.find(s=>s.entityId===p.id);
      if(!saved)return {...base,error:"Plano ainda não possui cenário salvo."};
      try{
        const savedConfig=parseBasket(object(saved.inputs).config);
        // Re-evaluate assumptions at current official catalog price, not the simulated price.
        const assessment=evaluateBasket(c,"PLAN",{...savedConfig,price:String(p.monthlyAmount)}).result as ReturnType<typeof planPrice>;
        return {...base,savedConfig,assessment};
      }catch(e){return {...base,error:errorMessage(e)};}
    }),
    packages:packageAssessments(c),alerts:alertDiagnostics(c),analytics:await analytics(actor,c,services),completedMinutes:String(completedMinutes),actuals:{closedCommands:closed._count._all,closedCommandRevenue:closed._sum.total?.toFixed(2)??"0.00",clubPaidGross:clubPaid._sum.amount?.toFixed(2)??"0.00"},history:history.map(h=>({...h,createdAt:h.createdAt.toISOString()}))};
}
async function snapshot(db:DB,actor:Actor,unitId:string,entityType:string,entityId:string,kind:string,name:string,inputs:unknown,outputs:unknown){
  return db.pricingSnapshot.create({data:{barberShopId:actor.shopId,unitId,entityType,entityId,kind,name,engineVersion:ENGINE_VERSION,inputs:json(inputs),outputs:json(outputs),actor:actor.actor},select:{id:true}});
}
export async function executePricing(actor:Actor,raw:unknown){
  if(!actor.canEdit||!actor.userId)fail("Acesso de consulta.");
  const body=object(raw), action=str(body,"action"), unitId=required(body.unitId,"Unidade"),period=required(body.period,"Competência",7);
  if(!validMonth(period))fail("Competência inválida.");
  return prisma.$transaction(async tx=>{
    const access=await liveRights(tx,actor.shopId,actor.userId!);
    if(!actionRights[action]||!access.rights.includes(actionRights[action]))fail("Permissão insuficiente para esta ação.");
    if(access.scope&&access.scope!==unitId)fail("Unidade não autorizada.");
    if(["service-approve","plan-approve"].includes(action)&&!access.owner)fail("Preço global exige aprovação do proprietário.");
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
    if(action==="alert-ack"){
      const id=required(body.id,"Alerta"),fingerprint=required(body.fingerprint,"Identificador",64);
      const alert=alertDiagnostics(c).find(a=>a.id===id&&a.fingerprint===fingerprint)??fail("Alerta alterado. Atualize o diagnóstico.");
      if(!alert.acknowledged)await snapshot(tx,actor,unitId,"ALERT",id,"ACKNOWLEDGED",alert.name,{fingerprint,period,reason:required(body.reason,"Motivo",300)},alert);
      return {acknowledged:true};
    }
    if(action==="package-approve"){
      if(body.confirm!==true||period!==currentMonth())fail("Confirme a aprovação na competência atual.");
      const config=parseBasket(body.config),validityDays=Number(decimal(body.validityDays,"Validade em dias","3650",0).toFixed());
      if(validityDays<1)fail("Informe uma validade positiva.");
      const evaluated=evaluateBasket(c,"PACKAGE",config),result=evaluated.result as ReturnType<typeof packagePrice>;
      if(result.belowMinimum||!result.viableTarget||result.commercialMinimum===null||new Prisma.Decimal(result.price).lt(result.commercialMinimum))fail("Preço abaixo da margem mínima ou meta inviável.");
      const id=body.packageId?required(body.packageId,"Pacote"):randomUUID();
      if(body.packageId&&!c.packageSnapshots.some(s=>s.entityId===id))fail("Pacote não autorizado.");
      const last=c.packageSnapshots.find(s=>s.entityId===id);
      if(last&&body.expectedApprovedAt!==last.createdAt.toISOString())fail("Pacote alterado. Atualize antes de aprovar.");
      const reason=required(body.reason,"Motivo",300);
      await snapshot(tx,actor,unitId,"PACKAGE",id,"PRICE_APPROVED",evaluated.name,{...evaluated.inputs,validityDays,reason,previousSnapshotId:last?.id??null},result);
      return {approved:true,id,price:result.price};
    }
    if(action==="plan-approve"){
      if(body.confirm!==true||period!==currentMonth())fail("Confirme a nova versão na competência atual.");
      const config=parseBasket(body.config),old=c.workspace.clubPlans.find(p=>p.id===config.planId&&p.active)??fail("Plano inválido.");
      if(body.expectedPrice!==String(old.monthlyAmount)||old.pricingSupersededBy)fail("Plano alterado ou já substituído.");
      if(c.workspace.clubPriceAdjustments.some(a=>a.planId===old.id&&a.status==="SCHEDULED"))fail("Há reajuste programado para o plano original.");
      // Do not reuse a PDF or pricing text that may contain the original contractual amount.
      const contract=await tx.clubPlanContract.findFirst({where:{barberShopId:actor.shopId,planId:old.id},select:{id:true}});
      if(contract)fail("Plano com contrato em arquivo: cadastre uma nova versão e contrato revisado pelo fluxo de Assinaturas.");
      const contractText=old.contractText?required(body.contractText,"Contrato revisado",12000):undefined;
      if(body.contractReviewed!==true)fail("Confirme a revisão das condições para novos contratos.");
      if(config.policy==="AGGRESSIVE")fail("Aprovação com risco financeiro não autorizada.");
      const newPrice=decimal(config.price,"Mensalidade","99999999.99",2),reason=required(body.reason,"Motivo",300);
      // Only approve explicit free-service entitlements. Complex discounts must be analysed manually before publication.
      const benefits=old.serviceBenefits??[];
      if(!benefits.length||old.productBenefits?.length||old.productCategoryBenefits?.length||old.subscriberDiscountPercent||old.partnerDiscountPercent||old.partners?.length||benefits.some(b=>b.discount!==100))fail("A versão automática exige benefícios de serviços gratuitos explicitamente cadastrados, sem descontos adicionais.");
      const units=await tx.barberShopUnit.findMany({where:{barberShopId:actor.shopId,active:true},select:{id:true}});
      const newId=randomUUID(),now=new Date().toISOString();
      for(const unit of units){
        const scoped=unit.id===unitId?c:await catalog(tx,actor.shopId,unit.id,period);
        const saved=scoped.planSnapshots.find(s=>s.entityId===old.id);
        const cfg=unit.id===unitId?config:saved?{...parseBasket(object(saved.inputs).config),price:config.price}:fail("Existe filial sem cenário do plano.");
        if(cfg.items.length!==benefits.length||benefits.some(b=>!cfg.items.some(i=>i.serviceId===b.id&&(cfg.unlimited||Number(i.maximum)===b.freeQuantity))))fail("Os benefícios simulados devem corresponder ao contrato.");
        const evaluated=buildBasket(scoped,"PLAN",cfg),r=evaluated.result as ReturnType<typeof planPrice>;
        if(r.expected.belowMinimum||!r.expected.viableTarget||r.integral.status==="PREJUIZO"||!r.recommended||newPrice.lt(r.recommended)||!evaluated.capacity||evaluated.capacity.overCapacity||evaluated.stressCapacity?.overCapacity)fail("Plano não atende preço recomendado, margem ou capacidade em todas as unidades.");
        const nextConfig={...cfg,planId:newId,name:old.name};
        await snapshot(tx,actor,unit.id,"PLAN",newId,"SIMULATION",old.name,{...evaluated.inputs,config:nextConfig},{result:r,capacity:evaluated.capacity,stressCapacity:evaluated.stressCapacity});
        await snapshot(tx,actor,unit.id,"PLAN",newId,"PRICE_APPROVED",old.name,{...evaluated.inputs,config:nextConfig,reason,previousPlanId:old.id,previousPrice:String(old.monthlyAmount)},{result:r,newPrice:newPrice.toFixed(2)});
      }
      old.hidden=true;old.pricingSupersededBy=newId;old.updatedAt=now;
      const next={...old,id:newId,hidden:false,monthlyAmount:newPrice.toNumber(),...(contractText?{contractText}:{}),createdAt:now,updatedAt:now};delete next.pricingSupersededBy;c.workspace.clubPlans.push(next);
      await tx.barberShop.update({where:{id:actor.shopId},data:{enabledFeatures:writeWorkspace(c.root,c.workspace)}});
      return {approved:true,id:newId,price:newPrice.toFixed(2)};
    }
    if(action==="scenario-preview"||action==="scenario-save"){
      const serviceId=required(body.serviceId,"Serviço"),sheet=c.sheets.find(s=>s.serviceId===serviceId)??fail("Salve a ficha antes de simular.");
      const original=parseSheet(sheet.config),config=parseSheet(body.config),profile=profileFor(c);
      const fixed=decimal(body.fixedCost,"Custos fixos"),occupancy=field(body.occupancy,"Ocupação",24),capacity=productiveCapacity({fixedCost:fixed.toFixed(),occupancy,professionals:profile.config.professionals,chairMinutes:profile.config.chairMinutes});
      const materialMultiplier=decimal(body.materialMultiplier,"Multiplicador de insumos","10").toFixed(),execution=field(body.execution,"Execução",24);
      const current=evaluateService(c,serviceId,original);
      const scenario={operationPerMinute:capacity.perMinute,materialMultiplier,execution};
      const simulated=evaluateService(c,serviceId,config,field(body.price,"Preço",24),scenario);
      const recommended=simulated.result.suggested?evaluateService(c,serviceId,config,simulated.result.suggested,scenario).result:null;
      const output={current:current.result,simulated:simulated.result,recommended,capacity};
      if(action==="scenario-save")await snapshot(tx,actor,unitId,"SERVICE",serviceId,"SIMULATION",required(body.name,"Nome",120),{period,original:current.inputs,simulated:simulated.inputs,scenario,capacity},output);
      return output;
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
