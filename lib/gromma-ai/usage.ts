import { prisma } from "@/lib/prisma";
import { costMicros, hasRates, usageMonth, readUsageConfig, type UsageConfig } from "./usage-config";
import { creditBalance, extraUsage, lockTokenAccount } from "./token-credits";
export async function reserveUsage(shopId:string,_c:UsageConfig,input:number,output:number){
 const month=usageMonth(),tokens=input+output;
 if(!Number.isSafeInteger(tokens)||tokens<1||tokens>100000000)return null;
 return prisma.$transaction(async tx=>{
  await lockTokenAccount(tx,shopId);
  const shop=await tx.barberShop.findUniqueOrThrow({where:{id:shopId},select:{enabledFeatures:true,status:true,accessReleased:true}});
  if(shop.status!=="APPROVED"||!shop.accessReleased)return null;
  const c=readUsageConfig(shop.enabledFeatures),estimate=costMicros(input,output,c);
  if(c.monthlyBudgetCents>0&&(!hasRates(c)||estimate>c.monthlyBudgetCents*10000))return null;
  const row=await tx.grommaAiUsage.upsert({where:{barberShopId_month:{barberShopId:shopId,month}},create:{barberShopId:shopId,month,includedTokens:c.monthlyTokens},update:{}});
  // Preserve existing historical usage on the first reservation after migration.
  const included=row.includedTokens??Math.max(c.monthlyTokens,row.accountedTokens);
  const nextExtra=extraUsage(row.accountedTokens+tokens,included),deltaExtra=nextExtra-row.extraTokens;
  if(deltaExtra>0 && deltaExtra>await creditBalance(shopId,tx))return null;
  if(row.requests>=c.monthlyRequests || (c.monthlyBudgetCents>0 && row.estimatedMicros+BigInt(estimate)>BigInt(c.monthlyBudgetCents*10000)))return null;
  await tx.grommaAiUsage.update({where:{id:row.id},data:{includedTokens:included,extraTokens:nextExtra,accountedTokens:{increment:tokens},estimatedMicros:{increment:BigInt(estimate)},requests:{increment:1},unsettled:{increment:1}}});
  return {id:row.id,shopId,tokens,estimate,config:c};
 });
}
export async function settleUsage(r:NonNullable<Awaited<ReturnType<typeof reserveUsage>>>,usage:unknown){
 const u=usage as {prompt_tokens?:number;completion_tokens?:number}|null;
 if(!u||!Number.isSafeInteger(u.prompt_tokens)||!Number.isSafeInteger(u.completion_tokens)||u.prompt_tokens!<0||u.completion_tokens!<0)return;
 const input=u.prompt_tokens!,output=u.completion_tokens!,tokens=input+output,estimate=costMicros(input,output,r.config);
 await prisma.$transaction(async tx=>{
  await lockTokenAccount(tx,r.shopId);
  const row=await tx.grommaAiUsage.findUniqueOrThrow({where:{id:r.id}});
  const total=row.accountedTokens+tokens-r.tokens;
  // Rebalance after actual usage: unused reservations restore paid credits.
  const extra=extraUsage(total,row.includedTokens??r.config.monthlyTokens);
  await tx.grommaAiUsage.update({where:{id:r.id},data:{extraTokens:extra,inputTokens:{increment:input},outputTokens:{increment:output},accountedTokens:{increment:tokens-r.tokens},estimatedMicros:{increment:BigInt(estimate-r.estimate)},unsettled:{decrement:1}}});
 });
}
