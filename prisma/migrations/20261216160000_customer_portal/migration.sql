CREATE TABLE IF NOT EXISTS "CustomerPortalAccount" (
"id" TEXT NOT NULL,
"barberShopId" TEXT NOT NULL,
"customerId" TEXT NOT NULL,
"email" TEXT NOT NULL,
"document" TEXT NOT NULL,
"phone" TEXT NOT NULL,
"passwordHash" TEXT NOT NULL,
"sessionHash" TEXT,
"sessionExpiry" TIMESTAMP(3),
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "CustomerPortalAccount_pkey" PRIMARY KEY ("id"),
CONSTRAINT "CustomerPortalAccount_barberShopId_fkey" FOREIGN KEY ("barberShopId") REFERENCES "BarberShop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
CONSTRAINT "CustomerPortalAccount_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerPortalAccount_customerId_key" ON "CustomerPortalAccount"("customerId");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerPortalAccount_sessionHash_key" ON "CustomerPortalAccount"("sessionHash");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerPortalAccount_barberShopId_email_key" ON "CustomerPortalAccount"("barberShopId","email");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerPortalAccount_barberShopId_document_key" ON "CustomerPortalAccount"("barberShopId","document");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerPortalAccount_barberShopId_phone_key" ON "CustomerPortalAccount"("barberShopId","phone");
