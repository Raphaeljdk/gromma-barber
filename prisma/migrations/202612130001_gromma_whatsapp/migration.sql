ALTER TABLE "GrommaAiConversation" ADD COLUMN "whatsappKey" TEXT, ADD COLUMN "processing" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "lastInboundAt" TIMESTAMP(3);
ALTER TABLE "GrommaAiMessage" ADD COLUMN "externalId" TEXT;
CREATE UNIQUE INDEX "GrommaAiConversation_whatsappKey_key" ON "GrommaAiConversation"("whatsappKey");
CREATE UNIQUE INDEX "GrommaAiMessage_externalId_key" ON "GrommaAiMessage"("externalId");
