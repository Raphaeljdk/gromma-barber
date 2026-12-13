ALTER TABLE "GrommaAiConversation" ADD COLUMN "whatsappKey" TEXT, ADD COLUMN "pendingOperation" JSONB, ADD COLUMN "processingUntil" TIMESTAMP(3), ADD COLUMN "lastInboundAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "GrommaAiConversation_whatsappKey_key" ON "GrommaAiConversation"("whatsappKey");
CREATE TABLE "GrommaAiContact" (
 "id" TEXT PRIMARY KEY, "barberShopId" TEXT NOT NULL, "phone" TEXT NOT NULL,
 "utilityConsent" BOOLEAN NOT NULL DEFAULT false, "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
 "consentEvidence" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "GrommaAiContact_barberShopId_phone_key" ON "GrommaAiContact"("barberShopId","phone");
CREATE TABLE "GrommaAiDelivery" (
 "id" TEXT PRIMARY KEY, "barberShopId" TEXT NOT NULL, "key" TEXT NOT NULL, "kind" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'CLAIMED', "providerId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "GrommaAiDelivery_barberShopId_key_key" ON "GrommaAiDelivery"("barberShopId","key");
CREATE INDEX "GrommaAiDelivery_barberShopId_createdAt_idx" ON "GrommaAiDelivery"("barberShopId","createdAt");
ALTER TABLE "GrommaAiContact" ADD CONSTRAINT "GrommaAiContact_barberShopId_fkey" FOREIGN KEY ("barberShopId") REFERENCES "BarberShop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GrommaAiDelivery" ADD CONSTRAINT "GrommaAiDelivery_barberShopId_fkey" FOREIGN KEY ("barberShopId") REFERENCES "BarberShop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
