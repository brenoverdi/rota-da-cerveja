CREATE TABLE "catalog_releases" (digest TEXT PRIMARY KEY, payload BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
