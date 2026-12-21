CREATE TABLE "CentralItem" (
 "id" TEXT PRIMARY KEY, "shop" TEXT NOT NULL REFERENCES "BarberShop"("id") ON DELETE CASCADE,
 "kind" TEXT NOT NULL, "subject" TEXT NOT NULL, "actor" TEXT NOT NULL, "data" TEXT NOT NULL,
 "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE ("shop","kind","subject")
);
CREATE INDEX "CentralItem_shop_kind_created_idx" ON "CentralItem"("shop","kind","created");
CREATE TABLE "TenantDevice" (
 "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "ShopUser"("id") ON DELETE CASCADE,
 "agent" TEXT NOT NULL, "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expires" TIMESTAMP(3) NOT NULL, "revoked" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "TenantDevice_userId_expires_idx" ON "TenantDevice"("userId","expires");
