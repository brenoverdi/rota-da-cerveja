CREATE TABLE catalog_channels (
  name TEXT PRIMARY KEY,
  digest TEXT NOT NULL REFERENCES catalog_releases(digest),
  collected_at TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
