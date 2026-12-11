-- Histórico da IA por barbearia, sem integração externa automática.
CREATE TYPE "GrommaAiConversationStatus" AS ENUM ('BOT','HUMAN','CLOSED');
CREATE TABLE "GrommaAiConversation" (
  "id" TEXT NOT NULL,
  "barberShopId" TEXT NOT NULL,
  "customerId" TEXT,
  "customerPhone" TEXT,
  "status" "GrommaAiConversationStatus" NOT NULL DEFAULT 'BOT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GrommaAiConversation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GrommaAiConversation_barberShopId_fkey" FOREIGN KEY ("barberShopId") REFERENCES "BarberShop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "GrommaAiConversation_barberShopId_updatedAt_idx" ON "GrommaAiConversation"("barberShopId", "updatedAt");
CREATE TABLE "GrommaAiMessage" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GrommaAiMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GrommaAiMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "GrommaAiConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "GrommaAiMessage_conversationId_createdAt_idx" ON "GrommaAiMessage"("conversationId", "createdAt");
