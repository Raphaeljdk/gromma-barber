export const FINANCIAL_MANAGEMENT_REPORTS:Record<string,string>={"rel-fin-estornos":"Estornos","rel-fin-faturamento":"Faturamento","rel-fin-saidas":"Despesas pagas","rel-fin-movimentacoes":"Movimentações","rel-fin-vendas-lucro":"Vendas e lucro"};
export const moneyCents=(value:unknown)=>Math.round(Number(value)*100);
export const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
export function distributeCents(total:number,weights:number[]){
 const denominator=sum(weights);if(!denominator)return weights.map(()=>0);
 let allocated=0,cumulative=0;
 return weights.map(weight=>{cumulative+=weight;const next=Math.round(total*cumulative/denominator);const value=next-allocated;allocated=next;return value;});
}
type FeePolicy={paymentConfigurations?:Record<string,{feePercent:number}>;debitFeePercent?:number;creditFeePercent?:number};
export function estimatePaymentFees(amounts:Record<string,number>,policy?:FeePolicy):number|null{
 let fees=0;for(const [method,amount] of Object.entries(amounts)){if(!amount)continue;const rate=policy?.paymentConfigurations?.[method]?.feePercent??(method==="DEBIT"?policy?.debitFeePercent:method==="CREDIT"?policy?.creditFeePercent:0);if(rate===undefined||!Number.isFinite(rate)||rate<0||rate>100)return null;fees+=Math.round(amount*rate/100);}return fees;
}
export function contribution(revenue:number,cost:number|null,commission:number|null,fee:number|null,fixed:number|null){
 if(cost===null||commission===null||fee===null)return {gross:cost===null?null:revenue-cost,mc:null,profit:null,percent:null};
 const gross=revenue-cost,mc=gross-commission-fee;return {gross,mc,profit:fixed===null?null:mc-fixed,percent:revenue?100*mc/revenue:null};
}
export function validManagementDate(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
