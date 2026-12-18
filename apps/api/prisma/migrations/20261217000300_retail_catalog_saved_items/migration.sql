CREATE TABLE "retail_catalog_saved_items" (
  "user_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" VARCHAR(8) NOT NULL CHECK ("kind" IN ('wishlist', 'shop')),
  "target_id" VARCHAR(50) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("user_id", "kind", "target_id")
);
