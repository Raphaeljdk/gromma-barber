import { Decimal } from "@prisma/client/runtime/library";

/** Percentages in the API are human percentages (e.g. "30"), money is BRL.
 * Prisma's decimal.js implementation is used without binary floating-point arithmetic.
 * All published thresholds are rounded upward; snapshots retain 12-place intermediate costs.
 */
const D = Decimal.clone({ precision: 48, rounding: Decimal.ROUND_HALF_UP });
export const ENGINE_VERSION = "gromma-pricing/1.0";
export type Money = string;
export class PricingError extends Error {}
function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new PricingError(message);
}
export function decimal(value: unknown, label: string, max = "99999999", decimals = 12): Decimal {
  requireThat(typeof value === "string" && new RegExp("^\\d{1,9}" + (decimals ? "(?:[.,]\\d{1," + decimals + "})?" : "") + "$").test(value), label + ": informe um valor válido.");
  const result = new D(value.replace(",", "."));
  requireThat(result.lte(max), label + ": valor fora do limite permitido.");
  return result;
}
const zero = new D(0), one = new D(1), hundred = new D(100);
const sum = (xs: Decimal[]) => xs.reduce((a,b) => a.plus(b), zero);
const percent = (value: unknown, label: string) => decimal(value, label, "100").div(hundred);
const text = (v: Decimal) => v.toDecimalPlaces(12).toFixed();
const brl = (v: Decimal) => v.toDecimalPlaces(2).toFixed(2);
const up = (v: Decimal) => v.toDecimalPlaces(2, Decimal.ROUND_CEIL).toFixed(2);
const pct = (v: Decimal) => v.times(100).toDecimalPlaces(4).toFixed(4);
export type CapacityInput = { fixedCost: Money; occupancy: string; professionals: { id: string; netMinutes: string }[]; chairMinutes?: string };
export function productiveCapacity(input: CapacityInput) {
  requireThat(input && Array.isArray(input.professionals) && input.professionals.length > 0 && input.professionals.length <= 250, "Informe a capacidade dos profissionais.");
  requireThat(new Set(input.professionals.map(p=>p.id)).size===input.professionals.length, "Profissional duplicado.");
  const theoretical = sum(input.professionals.map(p=>decimal(p.netMinutes,"Minutos disponíveis","44640",0)));
  const available = input.chairMinutes === undefined || input.chairMinutes === "" ? theoretical : Decimal.min(theoretical, decimal(input.chairMinutes,"Capacidade das cadeiras","99999999",0));
  const occupancy = percent(input.occupancy,"Ocupação");
  requireThat(occupancy.gt(0) && available.gt(0), "A ocupação e a capacidade precisam ser maiores que zero.");
  const planned = available.times(occupancy);
  const fixed = decimal(input.fixedCost,"Custos fixos");
  const perMinute = fixed.div(planned);
  return { theoreticalMinutes: text(theoretical), availableMinutes: text(available), productiveMinutes: text(planned), perMinute: text(perMinute), perHour: brl(perMinute.times(60)), fixedCost: brl(fixed) };
}
const units: Record<string,{ group: string; factor: string }> = {
  ml:{group:"volume",factor:"1"}, l:{group:"volume",factor:"1000"},
  g:{group:"massa",factor:"1"}, kg:{group:"massa",factor:"1000"},
  un:{group:"unidade",factor:"1"}, dz:{group:"unidade",factor:"12"},
};
export function materialCost(input: { price: string | null; packQuantity: string; packUnit: string; usedQuantity: string; usedUnit: string; waste: string; confirmedFree?: boolean }) {
  requireThat(input.price !== null && input.price !== "", "Insumo sem custo conhecido.");
  const price = decimal(input.price,"Custo da embalagem");
  requireThat(price.gt(0) || input.confirmedFree === true, "Custo zero não confirmado.");
  requireThat(Object.hasOwn(units,input.packUnit) && Object.hasOwn(units,input.usedUnit), "Unidade de medida inválida.");
  const pack = units[input.packUnit], used = units[input.usedUnit];
  requireThat(pack.group===used.group, "Unidades de medida incompatíveis.");
  const packSize = decimal(input.packQuantity,"Quantidade da embalagem").times(pack.factor);
  const consumption = decimal(input.usedQuantity,"Consumo").times(used.factor);
  requireThat(packSize.gt(0) && consumption.gt(0), "Quantidade e consumo precisam ser maiores que zero.");
  const adjusted = consumption.times(one.plus(percent(input.waste, "Desperdício")));
  return { cost: text(price.div(packSize).times(adjusted)), unitCost: text(price.div(packSize)), yield: text(packSize.div(adjusted)) };
}
export type Deduction = { name: string; rate: string; basis: "GROSS" | "AFTER_PREVIOUS" };
export function deductionRate(rules: Deduction[]) {
  requireThat(Array.isArray(rules) && rules.length<=16,"Deduções inválidas.");
  let total = zero;
  const names = new Set<string>();
  for (const rule of rules) {
    requireThat(typeof rule.name==="string" && rule.name.trim().length>0 && rule.name.length<=80 && !names.has(rule.name.trim().toLowerCase()), "Dedução duplicada ou inválida.");
    names.add(rule.name.trim().toLowerCase());
    const rate = percent(rule.rate,rule.name);
    requireThat(rule.basis==="GROSS" || rule.basis==="AFTER_PREVIOUS","Base de incidência inválida.");
    total=total.plus(rate.times(rule.basis==="GROSS" ? one : one.minus(total)));
    requireThat(total.lte(1),"Deduções excedem 100%.");
  }
  return total;
}
export function weightedPaymentRate(methods: {share:string; fee:string}[]) {
  requireThat(Array.isArray(methods) && methods.length>0 && methods.length<=20,"Informe os meios de pagamento.");
  const shares = methods.map(m=>percent(m.share,"Participação"));
  requireThat(sum(shares).eq(one),"As participações devem totalizar 100%.");
  return text(sum(methods.map((m,i)=>percent(m.fee,"Taxa").times(shares[i]))).times(100));
}
export type Rounding = "CENT" | "REAL" | "90" | "99" | "5" | "10";
export function commercialPrice(threshold: string, policy: Rounding): string {
  const v = decimal(threshold,"Preço recomendado");
  if (policy==="CENT") return up(v);
  if (policy==="REAL" || policy==="5" || policy==="10") {
    const step = policy==="REAL" ? 1 : Number(policy);
    return brl(v.div(step).ceil().times(step));
  }
  requireThat(policy==="90"||policy==="99","Arredondamento inválido.");
  const suffix=new D(policy).div(100);
  return brl(Decimal.max(zero, v.minus(suffix).ceil()).plus(suffix));
}
export type FinancialInput = { baseCost: Money; variableCost: Money; price: Money; deductions: Deduction[]; minMargin: string; targetMargin: string; minutes: string; volume: string; rounding: Rounding };
export type Status = "RENTAVEL"|"ATENCAO"|"PREJUIZO"|"NAO_ANALISADO"|"ALTO_RISCO";
export function financialPrice(input: FinancialInput) {
  const cost=decimal(input.baseCost,"Custo base"), variable=decimal(input.variableCost,"Custos variáveis");
  requireThat(variable.lte(cost),"Custo variável não pode exceder o custo base.");
  const price=decimal(input.price,"Preço atual"), duration=decimal(input.minutes,"Tempo total","99999999"), volume=decimal(input.volume,"Volume","99999999");
  requireThat(price.gt(0)&&duration.gt(0),"Preço e duração devem ser maiores que zero.");
  const rate=deductionRate(input.deductions), minimum=percent(input.minMargin,"Margem mínima"), target=percent(input.targetMargin,"Margem desejada");
  requireThat(target.gte(minimum),"Margem desejada inferior à mínima.");
  const threshold=(margin:Decimal) => one.minus(rate).minus(margin).gt(0)?up(cost.div(one.minus(rate).minus(margin))):null;
  const equilibrium=threshold(zero), commercialMinimum=threshold(minimum), ideal=threshold(target);
  const profit=price.times(one.minus(rate)).minus(cost), margin=profit.div(price);
  const contribution=price.times(one.minus(rate)).minus(variable);
  const suggested=ideal===null?null:commercialPrice(ideal,input.rounding);
  const recommended=suggested===null?null:new D(suggested).times(one.minus(rate)).minus(cost);
  const discount=commercialMinimum===null?zero:Decimal.max(zero,one.minus(new D(commercialMinimum).div(price)));
  const status:Status=profit.lt(0)?"PREJUIZO":margin.gte(target)?"RENTAVEL":"ATENCAO";
  return {
    version:ENGINE_VERSION, baseCost:text(cost), variableCost:text(variable), price:brl(price),
    deductions:pct(rate), equilibrium, commercialMinimum, ideal, suggested, profit:brl(profit), margin:pct(margin),
    contribution:brl(contribution), contributionMargin:pct(contribution.div(price)), profitPerHour:brl(profit.div(duration).times(60)),
    contributionPerHour:brl(contribution.div(duration).times(60)), maxDiscount:pct(discount),
    adjustment: ideal===null?null:pct(new D(ideal).div(price).minus(one)), recommendedProfit:recommended===null?null:brl(recommended),
    recommendedMargin:recommended===null?null:pct(recommended.div(new D(suggested!))),
    currentMonthly:brl(profit.times(volume)), projectedMonthly:recommended===null?null:brl(recommended.times(volume)),
    monthlyImpact:recommended===null?null:brl(recommended.minus(profit).times(volume)),
    annualImpact:recommended===null?null:brl(recommended.minus(profit).times(volume).times(12)),
    status, belowMinimum:margin.lt(minimum), viableTarget:ideal!==null, minutes:text(duration), volume:text(volume),
  };
}
export type ServiceInput = Omit<FinancialInput,"baseCost"|"variableCost"|"minutes"> & {
  operationPerMinute:string; execution:string; preparation:string; cleaning:string; materialCosts:string[];
  laborCost:string; fixedCommission:string; otherVariableCost:string; fixedFee:string;
};
export function servicePrice(input:ServiceInput) {
  const minutes=sum([decimal(input.execution,"Execução","600"),decimal(input.preparation,"Preparação","600"),decimal(input.cleaning,"Limpeza","600")]);
  requireThat(minutes.gt(0),"Duração total maior que zero.");
  const operation=decimal(input.operationPerMinute,"Custo operacional por minuto").times(minutes);
  const materials=sum(input.materialCosts.map(m=>decimal(m,"Custo do insumo")));
  const labor=decimal(input.laborCost,"Mão de obra fixa por atendimento");
  const variable=sum([materials,decimal(input.fixedCommission,"Comissão fixa"),decimal(input.otherVariableCost,"Outros custos variáveis"),decimal(input.fixedFee,"Taxa fixa")]);
  return { ...financialPrice({...input,baseCost:text(operation.plus(labor).plus(variable)),variableCost:text(variable),minutes:text(minutes)}),
    breakdown:{operation:text(operation),materials:text(materials),labor:text(labor),otherVariable:text(variable.minus(materials))} };
}
export type Item = { cost:string; variableCost:string; commissionPerUse:string; minutes:string; average:string; maximum:string|null; stress:string|null; conservative?:string|null; retail:string };
export type PlanPolicy = "CONSERVATIVE"|"BALANCED"|"BALANCED_MIN"|"AGGRESSIVE";
type Basket = Omit<FinancialInput,"baseCost"|"variableCost"|"minutes"> & { items:Item[]; additional:string; reserve:string };
function basket(input:Basket, use:"average"|"maximum"|"stress"|"conservative") {
  requireThat(Array.isArray(input.items)&&input.items.length>0&&input.items.length<=100,"Informe os serviços inclusos.");
  const sums=input.items.map(item=>{
    const cost=decimal(item.cost,"Custo do serviço"),variable=decimal(item.variableCost,"Custo variável do serviço"),commission=decimal(item.commissionPerUse,"Comissão por utilização");
    requireThat(variable.lte(cost),"Custo variável inválido.");
    const avg=decimal(item.average,"Utilização média","100000");
    if(item.maximum!==null)requireThat(avg.lte(decimal(item.maximum,"Limite","100000",0)),"Utilização média superior ao limite.");
    if(item.stress!==null)requireThat(decimal(item.stress,"Estresse","100000").gte(avg),"Estresse inferior à utilização esperada.");
    if(item.conservative!=null)requireThat(decimal(item.conservative,"Utilização conservadora","100000").gte(avg)&&item.stress!==null&&decimal(item.conservative,"Utilização conservadora","100000").lte(decimal(item.stress,"Estresse","100000")),"Cenários precisam seguir ordem esperada, conservadora e estresse.");
    const n=decimal(item[use],"Quantidade no cenário","100000");
    return { cost:cost.plus(commission).times(n),variable:variable.plus(commission).times(n),minutes:decimal(item.minutes,"Tempo do serviço","1200").times(n),retail:decimal(item.retail,"Preço avulso").times(n) };
  });
  const additional=decimal(input.additional,"Custos adicionais"),reserve=one.plus(percent(input.reserve,"Reserva"));
  const base=sum(sums.map(s=>s.cost)).plus(additional).times(reserve);
  const variable=sum(sums.map(s=>s.variable)).plus(additional).times(reserve);
  const minutes=sum(sums.map(s=>s.minutes));
  // For zero anticipated use, profit is meaningful but result per hour is undefined.
  const result=financialPrice({...input,baseCost:text(base),variableCost:text(variable),minutes:minutes.gt(0)?text(minutes):"1"});
  return {...result,minutes:text(minutes),profitPerHour:minutes.gt(0)?result.profitPerHour:null,contributionPerHour:minutes.gt(0)?result.contributionPerHour:null,retail:brl(sum(sums.map(s=>s.retail)))};
}
export function planPrice(input:Basket & { unlimited:boolean; policy:PlanPolicy }) {
  requireThat(["CONSERVATIVE","BALANCED","BALANCED_MIN","AGGRESSIVE"].includes(input.policy),"Política inválida.");
  requireThat(input.items.every(i=>input.unlimited ? i.maximum===null&&i.stress!==null&&i.conservative!=null : i.maximum!==null),"Plano limitado exige limites; ilimitado exige cenários.");
  const expected=basket(input,"average"), integral=basket(input,input.unlimited?"stress":"maximum");
  const conservative=input.unlimited?basket(input,"conservative"):null;
  const thresholds=input.policy==="CONSERVATIVE"?[integral.ideal]:input.policy==="BALANCED"?[expected.ideal,integral.equilibrium]:input.policy==="BALANCED_MIN"?[expected.ideal,integral.commercialMinimum]:[expected.ideal];
  const recommended=thresholds.some(t=>t===null)?null:commercialPrice(Decimal.max(...thresholds.map(t=>new D(t!))).toFixed(),input.rounding);
  const status:Status=expected.status==="PREJUIZO"?"PREJUIZO":integral.status==="PREJUIZO"?"ALTO_RISCO":expected.status;
  let sustainableUses:string|null=null, targetUses:string|null=null, infeasibleWithoutUse=false;
  if(input.items.length===1){
    const item=input.items[0], unit=decimal(item.cost,"Custo").plus(decimal(item.commissionPerUse,"Comissão")).times(one.plus(percent(input.reserve,"Reserva")));
    const extra=decimal(input.additional,"Custos adicionais").times(one.plus(percent(input.reserve,"Reserva")));
    const available=decimal(input.price,"Preço").times(one.minus(deductionRate(input.deductions))).minus(extra);
    infeasibleWithoutUse=available.lt(0);
    if(unit.gt(0)&&!infeasibleWithoutUse){
      sustainableUses=available.div(unit).floor().toFixed();
      const targeted=available.minus(decimal(input.price,"Preço").times(percent(input.targetMargin,"Margem desejada")));
      targetUses=targeted.lt(0)?null:targeted.div(unit).floor().toFixed();
    }
  }
  return {expected,integral,conservative,recommended,status,sustainableUses,targetUses,infeasibleWithoutUse,scenario:input.unlimited?"ESTRESSE":"INTEGRAL"};
}
export function packagePrice(input:Basket) {
  requireThat(input.items.every(i=>i.maximum!==null&&decimal(i.maximum,"Quantidade","100000",0).gt(0)&&decimal(i.average,"Quantidade").eq(i.maximum!)),"Informe a utilização integral de todos os serviços.");
  const result=basket(input,"maximum"), retail=new D(result.retail);
  return {...result,offeredDiscount:retail.gt(0)?pct(one.minus(new D(input.price).div(retail))):null,
    maximumRetailDiscount:retail.gt(0)&&result.commercialMinimum!==null?pct(Decimal.max(zero,one.minus(new D(result.commercialMinimum).div(retail)))):null};
}
export function planCapacity(productiveMinutes:string,reservedPercent:string, commitments:{members:string;minutesEach:string}[],newPlanMinutes:string) {
  const reserved=decimal(productiveMinutes,"Capacidade").times(percent(reservedPercent,"Reserva para planos"));
  const used=sum(commitments.map(c=>decimal(c.members,"Assinantes","99999999",0).times(decimal(c.minutesEach,"Minutos mensais"))));
  const each=decimal(newPlanMinutes,"Minutos por assinante");
  requireThat(each.gt(0),"Minutos por assinante devem ser positivos.");
  const remaining=reserved.minus(used);
  return {reserved:text(reserved),used:text(used),remaining:text(remaining),available:Decimal.max(zero,remaining).div(each).floor().toFixed(),overCapacity:remaining.lt(0)};
}
