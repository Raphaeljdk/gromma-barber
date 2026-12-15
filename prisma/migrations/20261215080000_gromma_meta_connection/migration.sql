CREATE TABLE "GrommaMetaConnection" (
  "barberShopId" TEXT NOT NULL,
  "phoneNumberId" TEXT NOT NULL,
  "wabaId" TEXT NOT NULL,
  "displayPhone" TEXT NOT NULL,
  "encryptedToken" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GrommaMetaConnection_pkey" PRIMARY KEY ("barberShopId"),
  CONSTRAINT "GrommaMetaConnection_barberShopId_fkey" FOREIGN KEY ("barberShopId") REFERENCES "BarberShop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GrommaMetaConnection_phoneNumberId_key" ON "GrommaMetaConnection"("phoneNumberId");
CREATE UNIQUE INDEX "GrommaMetaConnection_wabaId_key" ON "GrommaMetaConnection"("wabaId");
