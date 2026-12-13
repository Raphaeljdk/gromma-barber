const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const integer=(v:unknown,min:number,max:number,fallback:number)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:fallback;
export function readUsageConfig(features:unknown){
 const r=obj(obj(features).grommaAiUsageConfig);
 return {
  monthlyTokens:integer(r.monthlyTokens,10000,100000000,250000),
  monthlyRequests:integer(r.monthlyRequests,1,100000,1000),
  monthlyBudgetCents:integer(r.monthlyBudgetCents,0,200000,0),
  inputRateCents:integer(r.inputRateCents,0,1000000,0),
  outputRateCents:integer(r.outputRateCents,0,1000000,0),
 };
}
export type UsageConfig=ReturnType<typeof readUsageConfig>;
export const usageMonth=(date=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(date).slice(0,7);
export const costMicros=(input:number,output:number,c:UsageConfig)=>Math.ceil((input*c.inputRateCents+output*c.outputRateCents)/100);
export const hasRates=(c:UsageConfig)=>c.inputRateCents>0&&c.outputRateCents>0;
export function tokenReservation(messages:unknown[],maxOutput:number){
 return {input:Buffer.byteLength(JSON.stringify(messages),"utf8")+256,output:maxOutput};
}
