import { listCatalogVisibilityBlocks } from '../db/catalog/catalog-visibility.db';
import { listCatalogCorrections } from '../db/catalog/catalog-corrections.db';
import { readRetailCatalog } from './retail-snapshot';

export async function readRetailCatalogInputs() {
  const [blocks, corrections] = await Promise.all([listCatalogVisibilityBlocks(), listCatalogCorrections()]);
  return { blocks, corrections };
}

export async function readPublicRetailCatalog(now = Date.now()) {
  const { blocks, corrections } = await readRetailCatalogInputs();
  return readRetailCatalog(blocks, true, now, false, corrections);
}
