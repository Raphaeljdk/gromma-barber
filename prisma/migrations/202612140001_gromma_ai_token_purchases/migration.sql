ALTER TABLE "GrommaAiUsage" ADD COLUMN "includedTokens" INTEGER, ADD COLUMN "extraTokens" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "GrommaAiTokenPrice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "centsPerPack" INTEGER NOT NULL CHECK ("centsPerPack" BETWEEN 0 AND 1000000),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "GrommaAiTokenOrder" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "barberShopId" TEXT NOT NULL REFERENCES "BarberShop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tokens" INTEGER NOT NULL CHECK ("tokens" BETWEEN 10000 AND 1000000 AND "tokens" % 10000 = 0),
  "amountCents" INTEGER NOT NULL CHECK ("amountCents" > 0),
  "liveMode" BOOLEAN NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','PAID','REVERSED','FAILED')),
  "providerChargeId" TEXT,
  "paymentMethod" TEXT NOT NULL CHECK ("paymentMethod" IN ('pix','creditcard')),
  "checkoutUrl" TEXT,
  "paymentId" TEXT,
  "requestedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  "reversedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "GrommaAiTokenOrder_paymentId_key" ON "GrommaAiTokenOrder"("paymentId");
CREATE INDEX "GrommaAiTokenOrder_barberShopId_status_createdAt_idx" ON "GrommaAiTokenOrder"("barberShopId","status","createdAt");
