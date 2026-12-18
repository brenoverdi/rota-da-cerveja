import { createDisabledCatalogAdapter } from './catalog-adapter';

// Metadata only: these adapters make no network or store calls.
export const catalogAdapters = [
  createDisabledCatalogAdapter('cerveja-box'),
  createDisabledCatalogAdapter('beer-rock'),
  createDisabledCatalogAdapter('bierbaum'),
  createDisabledCatalogAdapter('krug-bier'),
  createDisabledCatalogAdapter('clube-do-malte'),
] as const;
