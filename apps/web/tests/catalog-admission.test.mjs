import assert from 'node:assert/strict'
import test from 'node:test'
import { planCensus, reviewedRatingIndex, recordDiscovery, discoverWithFallback, reconcileDraftMatches } from '../dev/catalog-discover-untappd.mjs'

const now = Date.parse('2026-12-22T11:00:00Z')
const source = 'https://untappd.com/b/casa-aurora/42'
const offer = { name: 'Cerveja Casa Aurora 350 ml', id: 'a', url: 'https://example.org/a', imageUrl: 'a.png', indexedAt: '2026-12-21' }
const row = { beer: 'Aurora', brewery: 'Casa', abv: 6, style: 'American IPA', query: 'Casa Aurora', evidence: [offer] }
const hit = { beerName: 'Aurora', brewery: 'Casa', abv: 6, style: 'IPA - American', score: 3.8, count: 51, source, beerId: 42,
  abvEvidence: '6% ABV', evidence: '(3.80) 51 Ratings', offerName: offer.name, offerImageUrl: offer.imageUrl, checkedOn: '2026-12-21' }
function state() { return { manual: {}, matches: {}, attempted: {}, updates: {} } }

test('draft import refuses a provisional match and only admits the exact observation once', () => {
  const input = state()
  const entry = { ...hit, verifiedAt: now - 60 }
  const apply = change => reconcileDraftMatches([row], input, { matches: { [offer.url]: { ...entry, ...change } } }, now)
  assert.equal(apply({ needsReview: true }), 0)
  assert.equal(apply({ statusUntappd: 'revisao' }), 0)
  assert.equal(apply({ beerName: 'Aurora 2022' }), 0)
  assert.equal(apply({}), 1)
  assert.equal(apply({}), 0)
})

test('a provisional ID cannot supply a score from the index or skip independent verification', async () => {
  const hint = { ...hit, needsReview: true, statusUntappd: 'revisao' }
  const input = state()
  input.manual[offer.url] = hint
  const queues = planCensus([{ ...row, rating: hint }], input, now)
  assert.equal(queues.refresh.length, 0)
  assert.equal(queues.reused.length, 0)
  assert.equal(queues.eligible[0][0].sourceHint, source)
  assert.equal(reviewedRatingIndex([hint])(queues.eligible[0][0]), undefined)
  const [wrong] = await discoverWithFallback(queues.eligible[0], async () => ({ ...hit, beerName: 'Aurora 2025' }))
  assert.equal(wrong.rating, undefined)
  const [right] = await discoverWithFallback(queues.eligible[0], async () => hit)
  assert.equal(right.rating.beerId, 42)
})

test('prioritizes a saved URL after the retailer independently supplies the missing ABV', () => {
  const input = state()
  const pending = { ...offer, candidateId: 'a', query: row.query, style: row.style, abv: null }
  recordDiscovery(input, [pending], { reason: 'metadataRequired', hint: source }, { outcomes: {} }, now - 60)
  const other = { ...row, beer: 'Outra', evidence: [{ ...offer, id: 'b' }] }
  const wait = planCensus([{ ...row, abv: null }], input, now)
  assert.equal(wait.eligible.length, 0)
  const ready = planCensus([other, row], input, now)
  assert.equal(ready.eligible[0][0].sourceHint, source)
  assert.equal(ready.eligible[0][0].abv, 6)
  assert.equal(ready.eligible.length, 2)
})
