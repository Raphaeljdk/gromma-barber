CREATE TABLE IF NOT EXISTS "ClubPlanContract" (
  "id" TEXT NOT NULL,
  "barberShopId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "content" BYTEA NOT NULL,
  "size" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClubPlanContract_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClubPlanContract_barberShopId_fkey" FOREIGN KEY ("barberShopId") REFERENCES "BarberShop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ClubPlanContract_barberShopId_planId_key" ON "ClubPlanContract"("barberShopId","planId");
