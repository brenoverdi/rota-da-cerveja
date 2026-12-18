-- Older deployments may already have these columns from an earlier schema sync.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "is_premium" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "searches_remaining" INTEGER NOT NULL DEFAULT 5;
