import { readRetailCatalogInputs } from '../services/catalog/public-retail-catalog';
import { readRetailCatalog } from '../services/catalog/retail-snapshot';

async function main() {
  const inStockOnly = process.argv.includes('--in-stock');
  const census = process.argv.includes('--census');
  // The storefront applies moderation and manual edits. Keep expired IDs for revalidation.
  const inputs = process.argv.includes('--public') ? await readRetailCatalogInputs() : { blocks: [], corrections: [] };
  const { labels } = await readRetailCatalog(inputs.blocks, inStockOnly, Date.now(), census, inputs.corrections, { inventory: true });
  const pendingOnly = process.argv.includes('--pending');
  const includeEvidence = process.argv.includes('--evidence');
  const queries = labels.filter(label => (census || label.untappdQuery) && (!pendingOnly || !label.rating?.score))
    .map(label => ({
      label,
      offers: label.presentations.flatMap(presentation => presentation.offers)
        .filter(offer => !inStockOnly || offer.stock === 'in_stock'),
    }))
    .filter(({ offers }) => offers.length > 0)
    .map(({ label, offers }) => ({
      ...(census && { labelId: label.id, rating: label.rating }),
      brewery: label.brewery,
      beer: label.name,
      query: label.untappdQuery || label.name,
      searchUrl: 'https://untappd.com/search?' + new URLSearchParams({ q: label.untappdQuery || label.name, type: 'beer' }),
      abv: label.abv,
      style: label.style,
      reviewedSource: label.rating?.source,
      offers: offers.map(offer => offer.url),
      ...(includeEvidence && { evidence: offers
        .filter(offer => census || (!offer.discoveryExcluded && offer.imageUrl))
        .map(offer => ({ ...(census && { discoveryExcluded: offer.discoveryExcluded }), id: offer.id, fingerprint: offer.sourceFingerprint, url: offer.url, name: offer.name, imageUrl: offer.imageUrl, indexedAt: offer.indexedAt })) }),
    }));
  console.log(JSON.stringify(queries, null, process.argv.includes('--compact') ? undefined : 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Erro ao preparar consultas.');
  process.exitCode = 1;
});
