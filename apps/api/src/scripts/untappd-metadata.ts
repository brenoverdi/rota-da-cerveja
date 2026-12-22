import { createProductMetadataLookup } from '../services/catalog-adapters/public-catalog';
import { repairRetailText } from '../services/catalog-adapters/beer-metadata';
import { publicCatalogSources } from '../services/catalog-adapters/retailer-sources';
import { readRetailCatalogInputs } from '../services/catalog/public-retail-catalog';
import prisma from '../services/prisma';
import { readRetailCatalog, type RetailMetadataObservation } from '../services/catalog/retail-snapshot';

const titleKey = (name: string) => repairRetailText(name).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

async function main() {
  const limit = Number(process.argv[2] ?? 24);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error('Limite de metadados inválido.');
  const buffers: Buffer[] = [];
  for await (const chunk of process.stdin) buffers.push(Buffer.from(chunk));
  const recent = new Set<string>(JSON.parse(Buffer.concat(buffers).toString('utf8') || '[]'));
  const { blocks, corrections } = await readRetailCatalogInputs();
  const { labels } = await readRetailCatalog(blocks, true, Date.now(), false, corrections, { inventory: true });
  const candidates = labels.filter(label => (!label.rating?.score || label.rating.needsReview || label.rating.statusUntappd === 'revisao') &&
    (!label.brewery || !label.style || label.abv === null)).flatMap(label => {
    const offers = label.presentations.flatMap(p => p.offers).filter(offer => !offer.discoveryExcluded && !recent.has(offer.url));
    return offers.slice(0, 1).map(offer => ({ label, offer }));
  }).slice(0, limit);
  const lookup = createProductMetadataLookup();
  const observations: Record<string, RetailMetadataObservation> = {};
  const outcomes = { unreadable: 0, changedTitle: 0, changedPhoto: 0, changedAbv: 0, noNewFields: 0 };
  async function check({ label, offer }: typeof candidates[number]) {
    const source = publicCatalogSources.find(shop => shop.id === offer.shopId);
    if (!source) return;
    const product = await lookup(source, offer.url);
    // Keep editions distinct even when a retailer has reused the listing URL.
    if (!product) { outcomes.unreadable++; return; }
    if (titleKey(product.name) !== titleKey(offer.name)) { outcomes.changedTitle++; return; }
    if (offer.imageUrl && product.imageUrl !== offer.imageUrl) { outcomes.changedPhoto++; return; }
    if (label.abv !== null && product.abv !== undefined && label.abv !== product.abv) { outcomes.changedAbv++; return; }
    const fields = {
      ...(!label.brewery && product.brewery && { brewery: product.brewery }),
      ...(!label.style && product.style && { style: product.style }),
      ...(label.abv === null && product.abv !== undefined && product.abv <= 25 && { abv: product.abv }),
    };
    if (!Object.keys(fields).length) { outcomes.noNewFields++; return; }
    observations[offer.url] = {
      source: offer.url, fingerprint: offer.sourceFingerprint, checkedAt: new Date().toISOString(), ...fields,
    };
  }
  for (let start = 0; start < candidates.length; start += 4) {
    await Promise.all(candidates.slice(start, start + 4).map(check));
  }
  console.log(JSON.stringify({ observations, outcomes, candidates: candidates.map(({ label, offer }) => ({
    candidateId: label.id, brewery: label.brewery, beer: label.name, edition: label.edition,
    style: label.style, abv: label.abv, source: offer.url,
  })) }));
}

main().catch(() => { console.error('Falha ao conferir metadados das lojas.'); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
