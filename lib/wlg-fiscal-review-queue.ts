import type { Prisma } from "@prisma/client";
import { readFiscalDraft,WLG_PROFILE_KIND,documentCandidates } from "./wlg-fiscal-config";
import { pilotAllowed } from "./wlg-pilot-client";
export const WLG_REVIEW_QUEUE_KIND="wlg-fiscal-review-queue-v1";
// Preview-only capture of paid commands. This is NOT a dispatch queue: no tax calculation,
// external calls, document numbers, or actual transmission occur in checkout.
export async function captureFiscalReview(tx:Prisma.TransactionClient,input:{shopId:string;unitId:string;commandId:string;closedAt:Date;totalCents:number;itemKinds:string[];actor:string}){
  if(process.env.VERCEL_ENV!=="preview"||process.env.WLG_PILOT_REVIEW_QUEUE_ENABLED!=="true"||
    process.env.WLG_PILOT_SHOP_ID!==input.shopId||process.env.WLG_PILOT_UNIT_ID!==input.unitId)return;
  const row=await tx.centralItem.findUnique({where:{shop_kind_subject:{shop:input.shopId,kind:WLG_PROFILE_KIND,subject:input.unitId}},select:{data:true}});
  const draft=readFiscalDraft(row?.data);
  if(!draft||!draft.wantsAutomation||!pilotAllowed(input.shopId,input.unitId,draft.cnpj))return;
  const chosen=documentCandidates(input.itemKinds);
  const key={shop:input.shopId,kind:WLG_REVIEW_QUEUE_KIND,subject:input.commandId};
  const data=JSON.stringify({version:1,unitId:input.unitId,commandId:input.commandId,closedAt:input.closedAt.toISOString(),totalCents:input.totalCents,documents:[...(chosen.nfse?["NFS-e"]:[]),...(chosen.nfce?["NFC-e"]:[])],status:"REVIEW_REQUIRED",environment:"homologation",reason:"Revisão contábil e homologação pendentes. Não enviado."});
  await tx.centralItem.upsert({where:{shop_kind_subject:key},create:{...key,actor:input.actor,data},update:{data,actor:input.actor}});
}
