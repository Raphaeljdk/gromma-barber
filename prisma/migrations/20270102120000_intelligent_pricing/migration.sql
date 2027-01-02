BEGIN;
-- Composite keys enforce tenant consistency, even for direct database writes.
CREATE UNIQUE INDEX "BarberShopUnit_id_barberShopId_key" ON "BarberShopUnit" ("id","barberShopId");
CREATE UNIQUE INDEX "Service_id_barberShopId_key" ON "Service" ("id","barberShopId");
CREATE TABLE "PricingProfile" (
  "id" TEXT PRIMARY KEY,
  "barberShopId" TEXT NOT NULL REFERENCES "BarberShop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "unitId" TEXT NOT NULL,
  "period" TEXT NOT NULL, "config" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "updatedBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PricingProfile_unitId_barberShopId_fkey" FOREIGN KEY ("unitId","barberShopId") REFERENCES "BarberShopUnit" ("id","barberShopId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PricingProfile_barberShopId_unitId_period_key" UNIQUE ("barberShopId","unitId","period")
);
CREATE TABLE "PricingSheet" (
  "id" TEXT PRIMARY KEY,
  "barberShopId" TEXT NOT NULL REFERENCES "BarberShop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "unitId" TEXT NOT NULL,
  "serviceId" TEXT NOT NULL,
  "config" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "updatedBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PricingSheet_unitId_barberShopId_fkey" FOREIGN KEY ("unitId","barberShopId") REFERENCES "BarberShopUnit" ("id","barberShopId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PricingSheet_serviceId_barberShopId_fkey" FOREIGN KEY ("serviceId","barberShopId") REFERENCES "Service" ("id","barberShopId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PricingSheet_barberShopId_unitId_serviceId_key" UNIQUE ("barberShopId","unitId","serviceId")
);
CREATE TABLE "PricingSnapshot" (
  "id" TEXT PRIMARY KEY,
  "barberShopId" TEXT NOT NULL REFERENCES "BarberShop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "unitId" TEXT NOT NULL,
  "entityType" TEXT NOT NULL, "entityId" TEXT NOT NULL, "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL, "engineVersion" TEXT NOT NULL, "inputs" JSONB NOT NULL, "outputs" JSONB NOT NULL,
  "actor" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PricingSnapshot_unitId_barberShopId_fkey" FOREIGN KEY ("unitId","barberShopId") REFERENCES "BarberShopUnit" ("id","barberShopId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PricingSnapshot_barberShopId_unitId_createdAt_idx" ON "PricingSnapshot" ("barberShopId","unitId","createdAt");
CREATE INDEX "PricingSnapshot_barberShopId_entityType_entityId_createdAt_idx" ON "PricingSnapshot" ("barberShopId","entityType","entityId","createdAt");
COMMIT;
