CREATE TABLE "retail_catalog_visibility_blocks" (
    "kind" VARCHAR(8) NOT NULL,
    "target_id" VARCHAR(64) NOT NULL,
    "reason" VARCHAR(350) NOT NULL,
    "actor_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "retail_catalog_visibility_blocks_pkey" PRIMARY KEY ("kind", "target_id"),
    CONSTRAINT "retail_catalog_visibility_kind_check" CHECK ("kind" IN ('shop', 'offer', 'rating'))
);

CREATE TABLE "retail_catalog_audit_events" (
    "id" SERIAL NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "target_id" VARCHAR(64) NOT NULL,
    "hidden" BOOLEAN NOT NULL,
    "reason" VARCHAR(350) NOT NULL,
    "actor_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "retail_catalog_audit_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "retail_catalog_audit_kind_check" CHECK ("kind" IN ('shop', 'offer', 'rating'))
);

CREATE INDEX "retail_catalog_audit_events_created_at_idx" ON "retail_catalog_audit_events"("created_at");
