BEGIN;
CREATE TYPE "CatalogSourceType" AS ENUM ('affiliate_feed','partner_api','manual','public_html');
CREATE TABLE retail_offer_origins (
  offer_id TEXT PRIMARY KEY,
  source_type "CatalogSourceType",
  last_checked_at TIMESTAMPTZ(6)
);
COMMIT;
