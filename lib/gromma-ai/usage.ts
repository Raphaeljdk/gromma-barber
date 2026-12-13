import { prisma } from "@/lib/prisma";
import { costMicros, hasRates, usageMonth, type UsageConfig } from "./usage-config";
export async function reserveUsage(shopId:string,c:UsageConfig,input:number,output:number){
 const month=usageMonth(),tokens=input+output,estimate=costMicros(input,output,c);
 if(tokens>c.monthlyTokens || (c.monthlyBudgetCents>0&&(!hasRates(c)||estimate>c.monthlyBudgetCents*10000)))return null;
 // Atomic bounded increment: concurrent requests cannot both spend the same remaining allowance.
 const result=await prisma.$transaction(async tx=>{
  const row=await tx.grommaAiUsage.upsert({where:{barberShopId_month:{barberShopId:shopId,month}},create:{barberShopId:shopId,month},update:{}});
  const where={id:row.id,accountedTokens:{lte:c.monthlyTokens-tokens},requests:{lt:c.monthlyRequests},...(c.monthlyBudgetCents?{estimatedMicros:{lte:BigInt(c.monthlyBudgetCents*10000-estimate)}}:{})};
  const claimed=await tx.grommaAiUsage.updateMany({where,data:{accountedTokens:{increment:tokens},estimatedMicros:{increment:BigInt(estimate)},requests:{increment:1},unsettled:{increment:1}}});
  return claimed.count?{id:row.id,tokens,estimate,config:c}:null;
 });
 return result;
}
export async function settleUsage(r:NonNullable<Awaited<ReturnType<typeof reserveUsage>>>,usage:unknown){
 const u=usage as {prompt_tokens?:number;completion_tokens?:number}|null;
 if(!u||!Number.isSafeInteger(u.prompt_tokens)||!Number.isSafeInteger(u.completion_tokens)||u.prompt_tokens!<0||u.completion_tokens!<0)return;
 const input=u.prompt_tokens!,output=u.completion_tokens!,tokens=input+output,estimate=costMicros(input,output,r.config);
 await prisma.grommaAiUsage.update({where:{id:r.id},data:{inputTokens:{increment:input},outputTokens:{increment:output},accountedTokens:{increment:tokens-r.tokens},estimatedMicros:{increment:BigInt(estimate-r.estimate)},unsettled:{decrement:1}}});
}
