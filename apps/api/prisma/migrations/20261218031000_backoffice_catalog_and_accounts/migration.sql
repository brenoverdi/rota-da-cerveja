ALTER TABLE "users"
  ADD COLUMN "suspended_at" TIMESTAMPTZ(3),
  ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "retail_catalog_corrections" (
  "offer_id" CHAR(24) NOT NULL,
  "kind" VARCHAR(8) NOT NULL,
  "fingerprint" CHAR(64) NOT NULL,
  "value" JSONB NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "retail_catalog_corrections_pkey" PRIMARY KEY ("offer_id", "kind")
);

CREATE TABLE "backoffice_change_events" (
  "id" SERIAL PRIMARY KEY,
  "area" VARCHAR(12) NOT NULL,
  "target_id" VARCHAR(64) NOT NULL,
  "action" VARCHAR(30) NOT NULL,
  "reason" VARCHAR(350) NOT NULL,
  "actor_id" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "backoffice_change_events_created_at_idx" ON "backoffice_change_events"("created_at");
