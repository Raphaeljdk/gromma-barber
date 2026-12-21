export type GoalMetric = "revenue" | "subscription" | "products" | "extras" | "subscriberSales";
export const GOAL_METRICS = [
  { key: "revenue", label: "Faturamento total" },
  { key: "subscription", label: "Faturamento de assinaturas" },
  { key: "products", label: "Vendas de produtos" },
  { key: "extras", label: "Vendas de serviços extras" },
  { key: "subscriberSales", label: "Vendas para assinantes" },
] as const;
export type Goals = Partial<Record<GoalMetric, number>>;
export type MonthlyGoals = { shop?: Goals; professionals?: Record<string, Goals> };
export type GoalBook = Record<string, MonthlyGoals>;
export type SaleKind = "walkIn" | "extra" | "product" | "subscription";
export type Sale = { month: string; professionalId: string | null; kind: SaleKind; category: string; cents: number; quantity: number; subscriber?: boolean };
export type Totals = { revenue: number; subscription: number; products: number; extras: number; walkIn: number; services: number; subscriberSales: number;
  subscriptionCount: number; productCount: number; extraCount: number; walkInCount: number; serviceCount: number };
export type Category = { name: string; kind: SaleKind; months: Record<string, { cents: number; quantity: number }> };
export type CommercialSeries = { months: Record<string, Totals>; categories: Category[]; pot: Record<string,{percent:number|null;cents:number}> };

export const isMonth = (input: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(input) && Number(input.slice(0,4)) >= 2000 && Number(input.slice(0,4)) <= 2099;
export const monthOf = (date: Date) => new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit"}).format(date);
export function fourMonths(current: string) {
  if (!isMonth(current)) throw new Error("Mês inválido");
  const date = new Date(current + "-01T12:00:00Z");
  return Array.from({length:4}, (_, i) => {
    const cursor = new Date(date); cursor.setUTCMonth(cursor.getUTCMonth() + i - 3);
    return cursor.toISOString().slice(0,7);
  });
}
export const emptyTotals = ():Totals => ({revenue:0,subscription:0,products:0,extras:0,walkIn:0,services:0,subscriberSales:0,
  subscriptionCount:0,productCount:0,extraCount:0,walkInCount:0,serviceCount:0});
export const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
export const quantity = (number: number) => number.toLocaleString("pt-BR", {maximumFractionDigits:3});
export const monthLabel = (month: string) => new Date(month + "-01T12:00:00Z").toLocaleDateString("pt-BR", {month:"short",year:"2-digit",timeZone:"UTC"}).replace(".","");
export const percentLabel = (value: number | null) => value === null ? "—" : value.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";
export const attainment = (actual: number, target?: number) => target !== undefined && target > 0 ? actual / target * 100 : null;
export const subscriptionPercent = (totals: Totals) => totals.revenue > 0 ? totals.subscription / totals.revenue * 100 : null;

function record(input: unknown): Record<string,unknown> {
  return input && typeof input === "object" && !Array.isArray(input) ? input as Record<string,unknown> : {};
}
function validGoals(value: unknown): Goals {
  const data = record(value), result: Goals = {};
  for (const {key} of GOAL_METRICS) {
    const amount = data[key];
    if (typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0 && amount <= 100_000_000_000) result[key] = amount;
  }
  return result;
}
/** One tenant-local goal book. Only exact keys, months and integer cent values are accepted. */
export function readGoalBook(features: unknown): GoalBook {
  const root = record(features), book = record(root.performanceGoals);
  const out: GoalBook = Object.create(null);
  for (const [month, raw] of Object.entries(book)) {
    if(!isMonth(month)) continue;
    const data=record(raw), professionals: Record<string, Goals> = Object.create(null);
    for(const [id, values] of Object.entries(record(data.professionals))) {
      if (/^[a-zA-Z0-9_-]{1,100}$/.test(id)) professionals[id] = validGoals(values);
    }
    out[month] = { shop:validGoals(data.shop), professionals };
  }
  return out;
}
export function goalCents(value: unknown): number | undefined {
  if(typeof value !== "string") throw new Error("Meta inválida.");
  const normalized=value.trim().replace(",",".");
  if(!normalized) return undefined;
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(normalized)) throw new Error("Informe valores válidos em reais.");
  const cents=Math.round(Number(normalized)*100);
  if(!Number.isSafeInteger(cents)||cents>100_000_000_000) throw new Error("Meta acima do limite permitido.");
  return cents;
}
export function updateGoalBook(book: GoalBook, month: string, professional: string | null, goals: Goals): GoalBook {
  if(!isMonth(month)) throw new Error("Mês inválido.");
  const previous=book[month]??{};
  return {...book,[month]:professional
    ? {...previous,professionals:{...previous.professionals,[professional]:goals}}
    : {...previous,shop:goals}};
}
export function summarizeSales(months: readonly string[], sales: readonly Sale[], professionalId?: string): CommercialSeries {
  const totals:Record<string,Totals>=Object.fromEntries(months.map(month=>[month,emptyTotals()]));
  const groups=new Map<string,Category>();
  for(const sale of sales) {
    const row=totals[sale.month];
    if(!row||(professionalId!==undefined&&sale.professionalId!==professionalId))continue;
    row.revenue+=sale.cents;
    if(sale.subscriber&&sale.kind!=="subscription")row.subscriberSales+=sale.cents;
    if(sale.kind==="subscription"){row.subscription+=sale.cents;row.subscriptionCount+=sale.quantity;}
    if(sale.kind==="product"){row.products+=sale.cents;row.productCount+=sale.quantity;}
    if(sale.kind==="walkIn"||sale.kind==="extra"){
      row.services+=sale.cents; row.serviceCount+=sale.quantity;
      if(sale.kind==="walkIn"){row.walkIn+=sale.cents;row.walkInCount+=sale.quantity;}
      else {row.extras+=sale.cents;row.extraCount+=sale.quantity;}
    }
    const key=sale.kind+"\0"+sale.category;
    const category=groups.get(key)??{name:sale.category,kind:sale.kind,months:Object.fromEntries(months.map(m=>[m,{cents:0,quantity:0}]))};
    category.months[sale.month].cents+=sale.cents;category.months[sale.month].quantity+=sale.quantity;groups.set(key,category);
  }
  return {months:totals,pot:{},categories:[...groups.values()].sort((a,b)=>a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name,"pt-BR"))};
}

/** A main paid service is avulso; other identifiable service lines linked to an appointment
 * are extras. If the principal cannot be identified, don't guess from price or order. */
export function serviceKind(mainId: string | null, mainName: string | null, serviceId: string | null, description: string): "walkIn" | "extra" {
  if (!mainId) return "walkIn";
  if (serviceId) return serviceId === mainId ? "walkIn" : "extra";
  if (mainName && description !== mainName) return "extra";
  return "walkIn";
}

/** Inclusive civil dates in the ERP's São Paulo calendar; legacy month links remain valid. */
export function reportDates(from:string,to:string,now:Date){
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(now);
  const startDay=isMonth(from)?from+"-01":from;
  const last=isMonth(to)?new Date(Date.UTC(Number(to.slice(0,4)),Number(to.slice(5)),0)).toISOString().slice(0,10):to;
  const endDay=isMonth(to)&&to===today.slice(0,7)?today:last;
  for(const day of [startDay,endDay]){
    if(!/^\d{4}-\d\d-\d\d$/.test(day)||!isMonth(day.slice(0,7))||new Date(day+"T12:00:00Z").toISOString().slice(0,10)!==day)throw Error("Data inválida");
  }
  const index=(day:string)=>Number(day.slice(0,4))*12+Number(day.slice(5,7));
  if(startDay>endDay||endDay>today||index(endDay)-index(startDay)>=12)throw Error("Período inválido");
  return {startDay,endDay,start:new Date(startDay+"T03:00:00Z"),end:new Date(Math.min(+now+1,Date.parse(endDay+"T03:00:00Z")+86400000))};
}

/** Compare the actual totals in the selected window. No extrapolation. */
export function monthlyChange(current: number, previous: number) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return (current - previous) / previous * 100;
}
