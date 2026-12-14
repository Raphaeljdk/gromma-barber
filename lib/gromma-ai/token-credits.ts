import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const PACK_TOKENS = 10000;
export const PACK_OPTIONS = [1, 2, 5, 10, 20, 50, 100] as const;
export const PRICE_ID = "global";
export function purchaseQuote(packs: number, cents: number) {
  if (!PACK_OPTIONS.some(n => n === packs) || !Number.isSafeInteger(cents) || cents < 1 || cents > 1000000) return null;
  return { tokens: packs * PACK_TOKENS, amountCents: packs * cents };
}
export function extraUsage(total: number, included: number) {
  return Math.max(0, total - included);
}
// Serialize usage, settlement and payment changes per tenant, never platform-wide.
export async function lockTokenAccount(tx: Prisma.TransactionClient, shopId: string) {
  const rows = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "BarberShop" WHERE "id" = ${shopId} FOR UPDATE`;
  if (!rows.length) throw Error("Unknown shop");
}
export async function creditBalance(shopId: string, db: Prisma.TransactionClient = prisma) {
  const shop = await db.barberShop.findUniqueOrThrow({where:{id:shopId},select:{isDemo:true}});
  const [purchases, used] = await Promise.all([
    db.grommaAiTokenOrder.aggregate({where:{barberShopId:shopId,status:"PAID",liveMode:!shop.isDemo},_sum:{tokens:true}}),
    db.grommaAiUsage.aggregate({where:{barberShopId:shopId},_sum:{extraTokens:true}}),
  ]);
  return (purchases._sum.tokens ?? 0) - (used._sum.extraTokens ?? 0);
}
