import test from 'node:test'
import assert from 'node:assert/strict'
import { checkKnown, checkKnownBatch, discoverWithFallback, planCensus, reconcileDraftMatches, recordDiscovery, replaceStateFile, takeDiscoveryBatch, ratingCoverage } from '../dev/catalog-discover-untappd.mjs'
import { createHtmlLookup, parseBeerPage } from '../dev/catalog-rating-html.mjs'

const source = 'https://untappd.com/b/praca-aurora-2026/123'
const html = '<link rel="canonical" href="' + source + '"><section class="beer"><h1>Aurora (2026)</h1>' +
  '<p class="brewery"><a>Praça</a></p><p class="style">Hazy IPA</p><p class="abv">6% ABV</p>' +
  '<span class="num">(4.14)</span><p class="raters">1,245 Ratings</p></section><div class="num">1.99</div>'
const page = parseBeerPage(html, source)
const candidate = { candidateId: 'aa', beerName: 'Aurora (2026)', name: 'Aurora 2026', brewery: 'Praça',
  style: 'Hazy IPA', abv: 6, query: 'Praça Aurora 2026' }
const answer = { opened: new Set([123]), items: [{ ...page, candidateId: 'aa' }] }
const now = Date.parse('2026-12-17T14:00:00Z')
const hour = 3600000
const empty = { manual: {}, matches: {}, attempted: {}, updates: {} }
const offer = { id: 'one', url: 'https://shop.example/one', name: 'Aurora 2026', imageUrl: 'label', indexedAt: '2026-12-16' }
const known = { ...page, offerName: offer.name, offerImageUrl: offer.imageUrl, checkedOn: '2026-12-12' }
const linked = { rating: known, evidence: [offer] }

test('follows a single Untappd redirect for the same ID and still verifies the actual edition', async () => {
  const short = 'https://untappd.com/beer/123'
  for (const [status, location] of [[301, source], [302, '/b/praca-aurora-2026/123'], [307, source], [308, source]]) {
    const calls = []
    const direct = createHtmlLookup({ allowed: true, gapMs: 0, request: async (url, options) => {
      calls.push([url, options.redirect])
      return url === short ? new Response(null, { status, headers: { location } })
        : new Response(html, { headers: { 'content-type': 'text/html' } })
    } })
    const [picked] = await discoverWithFallback([{ ...candidate, sourceHint: short }], direct)
    assert.equal(picked.rating?.source, source)
    assert.deepEqual(calls, [[short, 'manual'], [source, 'manual']])
    const [wrong] = await discoverWithFallback([{ ...candidate, sourceHint: short, abv: 6.1 }], direct)
    assert.equal(wrong.rating, undefined)
  }
})

test('does not follow unsafe or repeated redirects, including a changed beer ID', async () => {
  const short = 'https://untappd.com/beer/123'
  for (const location of ['//example.org/b/beer/123', '/beer/124', 'http://untappd.com/b/beer/123',
    'https://user@untappd.com/b/beer/123', source + '?q=x', source + '#x', '/search', short, 'http://[']) {
    let calls = 0
    const direct = createHtmlLookup({ allowed: true, gapMs: 0, request: async () => {
      calls++
      return new Response(null, { status: 301, headers: { location } })
    } })
    assert.equal(await direct({ sourceHint: short }), undefined)
    assert.equal(calls, 1, location)
  }
  let calls = 0
  const loop = createHtmlLookup({ allowed: true, gapMs: 0, request: async () => {
    calls++
    return new Response(null, { status: 301, headers: { location: calls === 1 ? source : short } })
  } })
  assert.equal(await loop({ sourceHint: short }), undefined)
  assert.equal(calls, 2)
})

test('keeps overdue confirmed scores apart from provisional records, missing scores and new discoveries', () => {
  const current = { ...known, verifiedAt: now - 71 * hour }
  const expired = { ...known, beerId: 456, source: source.replace(/123$/, '456'), verifiedAt: now - 72 * hour }
  const coverage = ratingCoverage([{ rating: current }, { rating: expired }, { rating: { ...current, statusUntappd: 'revisao' } },
    { rating: { ...current, score: null } }, {}, { rating: { ...current, verifiedAt: now + hour } }], now)
  assert.equal(coverage.withScore, 2)
  assert.equal(coverage.overdue, 1)
  assert.equal(coverage.remaining, 4)
  assert.deepEqual([...coverage.counted], [123, 456])
})

test('retries an omitted provisional URL and uses only the newly verified observation for refresh', () => {
  const provisional = { ...known, statusUntappd: 'revisao', source: 'https://untappd.com/beer/123', beerName: 'Unconfirmed' }
  const last = { ...candidate, ...offer, time: now - hour, reason: 'unreported', solo: true, matchingVersion: 6 }
  const input = { ...empty, manual: { [offer.url]: provisional }, attempted: { [offer.id]: last } }
  const pending = { ...candidate, beer: candidate.beerName, evidence: [offer], rating: provisional }
  const queue = planCensus([pending], input, now)
  assert.equal(queue.eligible[0][0].sourceHint, provisional.source)
  assert.equal(queue.refresh.length, 0)
  assert.equal(queue.summary.withScore, 0)
  const retry = planCensus([pending], { ...input, attempted: { one: { ...last, reason: 'searchFailed', nextAt: now + hour } } }, now)
  assert.equal(retry.eligible.length, 0)
  const verified = planCensus([{ ...linked, rating: { beerId: 123, source, score: 4.14, checkedOn: known.checkedOn } }],
    { ...input, matches: { [offer.url]: known } }, now)
  assert.equal(verified.refresh[0].beerName, known.beerName)
})

test('batches only pinned lookups and requires the opened ID for each candidate, even with identical titles', async () => {
  const pinned = { ...candidate, sourceHint: source, solo: true }
  const sibling = { ...pinned, candidateId: 'bb', sourceHint: 'https://untappd.com/beer/456' }
  const queue = [[pinned], [sibling], [candidate]]
  const batch = takeDiscoveryBatch(queue)
  assert.equal(batch.length, 2)
  assert.deepEqual(queue, [[candidate]])
  const results = await discoverWithFallback(batch.flat(), async () => undefined, async () => ({
    opened: new Set([123, 456]),
    items: [{ ...page, candidateId: 'aa' }, { ...page, candidateId: 'bb' }],
  }))
  assert.equal(results[0].rating.beerId, 123)
  assert.equal(results[1].rating, undefined)
})

test('a direct lookup pins the domain, page and score to the requested official beer ID', async () => {
  assert.equal(page.score, 4.14)
  assert.equal(page.count, 1245)
  assert.equal(parseBeerPage(html.replace('/123', '/124'), source), undefined)
  assert.equal(parseBeerPage(html.replace('1,245', '9'), source), undefined)
  let calls = 0
  const request = async url => {
    calls++
    const content = url === source ? html : '<div class="beer-item"><p class="name"><a href="' + source + '">Aurora</a></p></div>'
    return new Response(content, { headers: { 'content-type': 'text/html' } })
  }
  await createHtmlLookup({ request })(candidate)
  assert.equal(calls, 0)
  const direct = createHtmlLookup({ request, allowed: true, gapMs: 0 })
  await direct({ source: 'https://localhost/b/abc/123' })
  assert.equal(calls, 0)
  const [picked] = await discoverWithFallback([candidate], direct, () => { throw Error('unnecessary') })
  assert.equal(calls, 2)
  assert.equal(picked.via, 'html')
  assert.equal(picked.rating.score, 4.14)
})

test('fallback only accepts an opened individual page with matching evidence and edition', async () => {
  const miss = async () => undefined
  const [good] = await discoverWithFallback([candidate], miss, async () => answer)
  assert.equal(good.via, 'llm')
  assert.equal(good.rating.beerId, 123)
  for (const change of [{ name: 'Aurora 2025' }, { name: 'Aurora Lote 12' }, { abv: 5.9 }]) {
    const [bad] = await discoverWithFallback([{ ...candidate, ...change }], miss, async () => answer)
    assert.equal(bad.rating, undefined)
  }
  const [fake] = await discoverWithFallback([candidate], miss, async () => ({ ...answer, opened: new Set() }))
  assert.equal(fake.rating, undefined)
  assert.equal((await checkKnown(known, miss, async () => answer)).rating.score, 4.14)
  assert.equal((await checkKnown({ ...known, abv: 6.1 }, miss, async () => answer)).rating, undefined)
})

test('browser-only mode accepts exact evidence and leaves unresolved editions pending', async () => {
  const [picked, rejected] = await discoverWithFallback([candidate, { ...candidate, abv: 5.9 }], async () => page)
  assert.equal(picked.rating.beerId, 123)
  assert.deepEqual(rejected, { reason: 'unreported', via: 'html' })
  assert.deepEqual(await checkKnown(known, async () => undefined), { reason: 'unverified' })
})

test('census has no 180 item ceiling, includes incomplete offers and deduplicates known IDs', () => {
  const rows = Array.from({ length: 1600 }, (_, i) => ({ beer: 'IPA ' + i, brewery: null,
    evidence: [{ ...offer, id: String(i), url: String(i), imageUrl: undefined }] }))
  const state = { ...empty, manual: { [offer.url]: known } }
  const plan = planCensus([...rows, linked, linked], state, now)
  assert.equal(plan.groups.length, 1600)
  assert.equal(plan.refresh.length, 1)
  assert.equal(plan.summary.insufficientMetadata, 1600)
  assert.equal(plan.summary.activeLabels, 1602)
})

test('refresh starts early in the 72h window and failures do not renew observations', () => {
  const pending = updates => planCensus([linked], { ...empty, manual: { [offer.url]: known }, updates: { 123: updates } }, now).refresh.length
  assert.equal(pending({ verifiedAt: now - 47 * hour }), 0)
  assert.equal(pending({ verifiedAt: now - 48 * hour }), 1)
  assert.equal(pending({ verifiedAt: now - 48 * hour, attemptedAt: now - 48 * hour, nextAt: now + 12 * hour }), 1)
  assert.equal(pending({ verifiedAt: now - 49 * hour, attemptedAt: now - hour, nextAt: now + 2 * hour }), 0)
  assert.equal(pending({ verifiedAt: now - 73 * hour, attemptedAt: now - 2 * hour }), 1)
  assert.equal(pending({ attemptedAt: now - 1000 }), 0)
})

test('persists the first successful result without a previous attempt, then backs off on errors', () => {
  const state = { attempted: {}, matches: {} }
  const stats = { outcomes: {}, newLinks: 0, llm: 0 }
  const group = [{ ...candidate, ...offer }]
  recordDiscovery(state, group, { rating: page, via: 'llm' }, stats, now)
  assert.equal(state.matches[offer.url].score, 4.14)
  assert.equal(stats.newLinks, 1)
  assert.equal(state.attempted.aa.failures, 0)
  recordDiscovery(state, group, { reason: 'searchFailed' }, stats, now + 100)
  assert.equal(state.attempted.aa.nextAt, now + 100 + hour)
  assert.equal(state.matches[offer.url].verifiedAt, now)
})

test('gives a complete omitted candidate one solo retry after first attempts, without crowding the regular queue', () => {
  const pending = { ...candidate, beer: candidate.beerName, evidence: [offer] }
  const fresh = { ...pending, beer: 'Outro', evidence: [{ ...offer, id: 'two', name: 'Outro' }] }
  const last = { ...candidate, ...offer, time: now, reason: 'unreported' }
  const queue = (hours, solo = false) => planCensus([pending, fresh], {
    ...empty, attempted: { one: { ...last, solo } },
  }, now + hours * hour).groups
  assert.equal(queue(5).length, 1)
  const due = queue(6)
  assert.deepEqual(takeDiscoveryBatch(due).map(([row]) => row.candidateId), ['two'])
  assert.deepEqual(takeDiscoveryBatch(due).map(([row]) => row.candidateId), ['one'])
  assert.equal(queue(7, true).length, 1)
  assert.equal(queue(60, true).length, 2)
})

test('the census separates incomplete evidence from billable lookups', () => {
  const base = { ...candidate, beer: candidate.beerName, evidence: [offer] }
  const plan = planCensus([base, { ...base, brewery: null }, { ...base, evidence: [{ ...offer, discoveryExcluded: true }] }], empty, now)
  assert.equal(plan.summary.missing.brewery, 1)
  assert.equal(plan.eligible.length, 1)
  assert.equal(plan.groups.length, 3)
})

test('rechecks a known link once when matching rules changed, preserving the normal interval afterward', () => {
  const pending = { ...candidate, beer: candidate.beerName, evidence: [offer] }
  const last = { ...candidate, ...offer, time: now, reason: 'title', hint: source, nextAt: now + 60 * hour }
  const state = { ...empty, attempted: { [offer.id]: last } }
  const queue = planCensus([pending], state, now + hour).eligible
  assert.equal(queue.length, 1)
  assert.equal(queue[0][0].sourceHint, source)
  assert.equal(queue[0][0].solo, true)
  recordDiscovery(state, queue[0], { reason: 'title', hint: source, via: 'llm' },
    { outcomes: {}, newLinks: 0, llm: 0 }, now + hour)
  assert.equal(planCensus([pending], state, now + 2 * hour).eligible.length, 0)
});

test('retries a transient Windows lock without discarding the previous checkpoint', async () => {
  const calls = []
  const waits = []
  await replaceStateFile('notes.tmp', 'notes.json', async (source, target) => {
    calls.push([source, target])
    if (calls.length < 3) throw Object.assign(new Error('locked'), { code: 'EPERM' })
  }, (delay) => waits.push(delay));
  assert.deepEqual(calls, Array(3).fill(['notes.tmp', 'notes.json']));
  assert.deepEqual(waits, [100, 200]);
  await assert.rejects(replaceStateFile('notes.tmp', 'notes.json', async () => {
    throw Object.assign(new Error('bad path'), { code: 'ENOENT' })
  }), { code: 'ENOENT' });
});

test('batch refresh reuses one lookup and keeps an absent ID pending', async () => {
  const other = { ...known, beerId: 456, source: source.replace(/123$/, '456') }
  let calls = 0
  const result = await checkKnownBatch([known, other], async () => undefined, async matches => {
    calls++
    assert.deepEqual(matches.map(match => match.beerId), [123, 456])
    return { items: [{ ...page, evidence: '(4.10) 1,246 Ratings', count: 1246, score: 4.1 }], opened: new Set([123]) }
  })
  assert.equal(calls, 1)
  assert.equal(result[0].rating?.score, 4.1)
  assert.equal(result[1].reason, 'unverified')
})


test('reads the public product card and ignores stats attached to a recommended beer', () => {
  const product = '<link rel="canonical" href="' + source + '">' +
    '<div class="box b_info"><div class="content"><div class="top"><div class="basic"><div class="name">' +
    '<h1>Aurora (2026)</h1><p class="brewery"><a>Praça</a></p><p class="style">Hazy IPA</p>' +
    '</div></div></div><div class="details"><div class="abv">6% ABV</div><div class="num">(4.14)</div>' +
    '<div class="raters">1,245 Ratings</div></div></div></div>' +
    '<section class="box"><p class="num">(1.01)</p><p class="raters">842 Ratings</p></section>'
  assert.equal(parseBeerPage(product, source).score, 4.14)
  assert.equal(parseBeerPage(product, source).count, 1245)
  assert.equal(parseBeerPage(product.replace('<div class="num">(4.14)</div>', ''), source), undefined)
})

test('normalizes a browser search only when one returned product matches the edition', async () => {
  const sibling = 'https://untappd.com/b/praca-aurora-2025/124'
  const resultPage = '<div class="beer-item"><p class="name"><a href="' + source + '">2026</a>' +
    '<a href="' + sibling + '">2025</a></p></div>'
  const buildLookup = otherPage => createHtmlLookup({
    allowed: true, gapMs: 0, accept: (_input, page) => page.beerName === candidate.beerName,
    request: async link => new Response(link === source ? html : link === sibling ? otherPage : resultPage,
      { headers: { 'content-type': 'text/html' } }),
  })
  const variant = html.replaceAll(source, sibling).replace('Aurora (2026)', 'Aurora (2025)')
  assert.equal((await buildLookup(variant)(candidate)).beerId, 123)
  assert.equal(await buildLookup(variant.replace('Aurora (2025)', 'Aurora (2026)'))(candidate), undefined)
})


test('asks the model for another record when the browser ruled out the saved hint', async () => {
  const hint = 'https://untappd.com/b/praca-aurora-2025/124'
  const [picked] = await discoverWithFallback([{ ...candidate, sourceHint: hint }],
    async () => ({ ...page, source: hint, beerId: 124, beerName: 'Aurora (2025)' }),
    async ([input]) => {
      assert.equal(input.sourceHint, undefined)
      assert.equal(input.rejectedBeerId, 124)
      return answer
    })
  assert.equal(picked.rating.beerId, 123)
  assert.equal(picked.via, 'llm')
})


test('reconciles an offline rating only while the same edition is public and the observation is current', () => {
  const local = { ...candidate, beer: candidate.beerName, evidence: [offer] }
  const exact = { ...known, verifiedAt: now - 60_000 }
  const draft = { matches: { [offer.url]: exact } }
  const live = () => ({ matches: {}, manual: {} })
  const applied = live()
  assert.equal(reconcileDraftMatches([local], applied, draft, now), 1)
  assert.equal(applied.matches[offer.url].beerId, exact.beerId)
  assert.equal(reconcileDraftMatches([local], applied, draft, now), 0)
  assert.equal(reconcileDraftMatches([], live(), draft, now), 0)
  assert.equal(reconcileDraftMatches([{ ...local, abv: 7 }], live(), draft, now), 0)
  assert.equal(reconcileDraftMatches([local], live(), draft, now + 73 * hour), 0)
  assert.equal(reconcileDraftMatches([{ ...local, rating: { beerId: 55 } }], live(), draft, now), 0)
})
