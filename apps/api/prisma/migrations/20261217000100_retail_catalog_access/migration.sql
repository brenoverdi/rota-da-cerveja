ALTER TABLE "users" ADD COLUMN "stripe_customer_id" TEXT;
CREATE UNIQUE INDEX "users_stripe_customer_id_key" ON "users" ("stripe_customer_id");

CREATE TABLE "retail_catalog_quotas" (
  "key" VARCHAR(64) PRIMARY KEY,
  "used" INTEGER NOT NULL CHECK ("used" BETWEEN 1 AND 50),
  "expires_at" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "retail_catalog_quotas_expires_at_idx" ON "retail_catalog_quotas" ("expires_at");
