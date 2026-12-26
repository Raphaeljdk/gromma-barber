-- Additive and backwards-compatible: account avatars are not loaded with ShopUser.
CREATE TABLE "AccountProfilePhoto" (
    "userId" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AccountProfilePhoto_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "AccountProfilePhoto_size_check" CHECK (octet_length("bytes") BETWEEN 4 AND 1048576)
);
ALTER TABLE "AccountProfilePhoto" ADD CONSTRAINT "AccountProfilePhoto_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "ShopUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
