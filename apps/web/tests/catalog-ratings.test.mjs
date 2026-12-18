import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalogRating } from '../src/data/catalog-ratings.mjs'
import { readSearchResult, untappdBeerId } from '../dev/catalog-rating-search.mjs'
import { createUntappdRatings, validateSourcedRating } from '../dev/catalog-untappd.mjs'

const offer = { name: 'Cerveja', imageUrl: 'https://loja.example/lata.jpg', url: 'https://loja.example/produto' }
const source = 'https://untappd.com/b/cervejaria-cerveja-original/7'
const match = { beerId: 7, beerName: 'Cerveja Original', brewery: 'Cervejaria', source, offerName: offer.name, offerImageUrl: offer.imageUrl, score: 3.8, count: 15 }
const row = { beerId: 7, beerName: 'Cerveja Original', brewery: 'Cervejaria', source, score: 4.12, count: 21, evidence: '(4.12)\n\n21 Ratings' }
const opened = new Set([7])
const matches = { [offer.url]: match }

test('a different label or picture at the same store URL does not inherit the rating', () => {
  assert.equal(catalogRating({ ...offer, name: 'Outra edição' }, matches, {}, 0), undefined)
  assert.equal(catalogRating({ ...offer, imageUrl: 'https://loja.example/nova.jpg' }, matches, {}, 0), undefined)
  assert.equal(catalogRating({ ...offer, url: 'https://loja.example/outro' }, matches, {}, 0), undefined)
})

test('the verified observation must agree with the official page, ID, beer, brewery and both displayed numbers', () => {
  assert.deepEqual(validateSourcedRating(row, match, opened), { score: 4.12, count: 21 })
  assert.equal(validateSourcedRating(row, match, new Set()), undefined)
  for (const candidate of [
    { ...row, beerId: 9 },
    { ...row, beerName: 'Cerveja Edição 2026' },
    { ...row, brewery: 'Outra cervejaria' },
    { ...row, source: 'https://untappd.com.fake.example/b/cervejaria-cerveja-original/7' },
    { ...row, source: source.replace('/7', '/8') },
    { ...row, score: 4.85 },
    { ...row, count: 14, evidence: '(4.12) 14 Ratings' },
    { ...row, evidence: 'Nota 4,12 de fulano' },
  ]) assert.equal(validateSourcedRating(candidate, match, opened), undefined)
})

test('a search query is not proof of opening a beer page', () => {
  const events = [
    { type: 'item.completed', item: { type: 'web_search', action: { type: 'search', query: source } } },
    { type: 'item.completed', item: { type: 'web_search', action: { type: 'open_page', url: 'https://untappd.com/v/um-bar/7' } } },
    { type: 'item.completed', item: { type: 'web_search', action: { type: 'find_in_page', url: source.replace('/7', '/8') } } },
    { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ items: [row] }) } },
  ]
  const parsed = readSearchResult(events.map(x => JSON.stringify(x)).join('\n'))
  assert.deepEqual([...parsed.opened], [8])
  assert.equal(validateSourcedRating(parsed.items[0], match, parsed.opened), undefined)
  assert.equal(untappdBeerId(source + '/photos'), undefined)
})

test('fresh matches override reviewed ratings only for the lifetime of the cache', () => {
  const valid = { score: 4.12, expiresAt: 20 }
  assert.equal(catalogRating(offer, matches, { 7: valid }, 10)?.score, 4.12)
  assert.equal(catalogRating(offer, matches, { 7: valid }, 20)?.score, 3.8)
})

test('a confirmed beer without a public score displays no number until there is a verified refresh', () => {
  const pending = { [offer.url]: { ...match, score: null, count: 5 } }
  assert.equal(catalogRating(offer, pending, {}, 0), undefined)
  assert.equal(catalogRating(offer, pending, { 7: { score: 4.12, expiresAt: 20 } }, 10)?.score, 4.12)
})

test('concurrent callers use one job and retry after a transient failure', async () => {
  let time = 0
  let calls = 0
  const service = createUntappdRatings({
    readMatches: async () => new Map([[7, match]]),
    search: async () => {
      calls++
      if (calls === 1) throw Error('Temporariamente indisponível')
      return { items: [row], opened }
    },
    now: () => time,
  })
  try {
    await Promise.all([service.refreshIfDue(), service.refreshIfDue()])
    assert.equal(calls, 1)
    assert.equal(service.read().status, 'unavailable')
    time = 60 * 60 * 1000
    await service.refreshIfDue()
    assert.equal(service.read().ratings[7].score, 4.12)
    assert.equal(service.read().status, 'verified')
    assert.equal(calls, 2)
  } finally { service.close() }
})
