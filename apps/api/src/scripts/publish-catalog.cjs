// Run from apps/api with credentials scoped to the test database.
const { gzipSync } = require('node:zlib')
const { createHash } = require('node:crypto')
const { readFileSync } = require('node:fs')
const prisma = require('../services/prisma/index.ts').default
const { readCatalogRelease } = require('../services/catalog/catalog-release.ts')
const { readPublicRetailCatalog, readRetailCatalogInputs } = require('../services/catalog/public-retail-catalog.ts')
const { readRetailCatalog } = require('../services/catalog/retail-snapshot.ts')
const { assertRatingContinuity, preparePublication, priorAdmissions, storeSize } = require('../services/catalog/publication.ts')

async function measure(digest, now) {
  process.env.ROTA_CATALOG_RELEASE = digest
  const { labels, shops } = await readPublicRetailCatalog(now)
  const counts = [labels.length, shops.length, labels.filter(x => x.rating?.score).length,
    labels.flatMap(x => x.presentations.flatMap(p => p.offers)).length]
  return { counts, labels }
}

// The offer ID uses the same canonical URL as the storefront and moderation.
async function recordOrigins(snapshot) {
  const { retailOfferId } = require('../services/catalog/retail-snapshot.ts')
  const rows = new Map()
  for (const shop of snapshot.stores) for (const offer of shop.offers) {
    if (!offer.url || !Number.isFinite(Date.parse(offer.observedAt))) continue
    const id = retailOfferId(offer.url)
    if (rows.has(id) && Date.parse(rows.get(id).checked) >= Date.parse(offer.observedAt)) continue
    const type = offer.sourceType ?? (shop.listing === 'https://www.clubedomalte.com.br/cervejas' ? 'public_html' : null)
    rows.set(id, {id, type, checked:offer.observedAt})
  }
  await prisma.$executeRaw`INSERT INTO retail_offer_origins (offer_id,source_type,last_checked_at)
    SELECT id, type::"CatalogSourceType", checked FROM jsonb_to_recordset(${JSON.stringify([...rows.values()])}::jsonb)
      AS t(id text, type text, checked timestamptz)
    ON CONFLICT (offer_id) DO UPDATE SET last_checked_at=EXCLUDED.last_checked_at,
      source_type=COALESCE(EXCLUDED.source_type,retail_offer_origins.source_type)
    WHERE retail_offer_origins.last_checked_at IS NULL OR EXCLUDED.last_checked_at > retail_offer_origins.last_checked_at`
}

async function publish() {
  const host = new URL(process.env.DATABASE_URL).hostname
  if (!host.endsWith('.neon.tech') || process.env.VERCEL_ENV !== 'preview') throw Error('Wrong target')
  const [previous] = await prisma.$queryRaw`SELECT digest FROM catalog_channels WHERE name='preview'`
  const read = name => JSON.parse(readFileSync('../web/src/data/catalog-' + name + '.json', 'utf8'))
  const { matches, metadata, updates } = read('untappd-discovered.local')
  const snapshot = read('retail-offers.snapshot')
  const collected = new Date(snapshot.collectedAt)
  const now = Date.now()
  if (!(now >= +collected && now - collected < 36 * 3600000)) throw Error('Invalid collection time')
  const [old] = previous ? await readCatalogRelease(previous.digest) : []
  if (old && Date.parse(old.collectedAt) > +collected) throw Error('Older collection')
  const { blocks, corrections } = await readRetailCatalogInputs()
  const data = [snapshot, read('untappd-ratings'), { matches, metadata, updates }, read('retail-metadata.local')]
  // Use one immutable input for admission and publication, even while the next job updates local files.
  const legacy = old && !old.admittedOffers
    ? (await readRetailCatalog(blocks, true, now, false, corrections, { data: await readCatalogRelease(previous.digest) })).labels
    : []
  const { labels } = await readRetailCatalog(blocks, true, now, false, corrections, { data })
  const prepared = preparePublication(snapshot, labels, priorAdmissions(old, legacy), now)
  console.log('admission', { newLabels: prepared.newLabels, pendingLabels: prepared.pendingLabels })
  data[0] = prepared.snapshot
  const payload = gzipSync(JSON.stringify(data))
  const digest = createHash('sha256').update(payload).digest('hex')
  if (previous?.digest === digest) {
    await recordOrigins(snapshot)
    return console.log('unchanged', digest.slice(0,12))
  }
  // Check before promotion. Old releases are immutable and can be selected again.
  await prisma.$executeRaw`INSERT INTO catalog_releases (digest, payload) VALUES (${digest}, ${payload}) ON CONFLICT DO NOTHING`
  const { counts, labels: visible } = await measure(digest, now)
  console.log(counts)
  console.log('ratings', { confirmed: counts[2], awaitingRefresh: visible.filter(l => l.rating?.stale).length })
  if (counts.some((v,i) => v < [1500,21,0,1700][i])) throw Error('Insufficient coverage')
  if (previous) {
    const { counts: before, labels: prior } = await measure(previous.digest, now)
    assertRatingContinuity(prior, visible)
    if (counts.some((v,i) => v < before[i] * 0.9)) throw Error('Coverage drop')
    for (const shop of old.stores) {
      const current = snapshot.stores.find(s => s.listing === shop.listing)
      if (!current || current.offers.length < storeSize(shop) * 0.7) throw Error('Store regression')
    }
  } else if (counts[2] < 1300) throw Error('Missing ratings')
  // Compare-and-swap prevents a concurrent collector from overwriting a newer release.
  const changed = await prisma.$executeRaw`INSERT INTO catalog_channels(name,digest,collected_at)
    VALUES ('preview',${digest},${collected}) ON CONFLICT(name) DO UPDATE SET
    digest=EXCLUDED.digest,collected_at=EXCLUDED.collected_at,published_at=now()
    WHERE catalog_channels.digest=${previous?.digest ?? ''} AND catalog_channels.collected_at<=EXCLUDED.collected_at`
  if (changed !== 1) throw Error('Concurrent publication')
  await recordOrigins(snapshot)
  console.log('published', digest.slice(0,12))
}
publish().catch(e => { console.error(e.code || (e.message.length < 45 ? e.message : e.name)); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
