import assert from 'node:assert/strict'
import test from 'node:test'
import { exactDiscoveredRating, exactOfferGroups, reviewedRatingIndex, verifyDiscoveredBatch } from '../dev/catalog-discover-untappd.mjs'

const expected = { candidateId: 'sample', brewery: 'Cervejaria da Praça', beerName: 'Aurora (2026)', abv: 6.2, style: 'Hazy IPA' }
const source = 'https://untappd.com/b/cervejaria-da-praca-aurora-2026/123456'
const result = {
  candidateId: 'sample', brewery: 'Da Praça', beerName: 'Aurora (2026)',
  abv: 6.2, style: 'IPA - New England / Hazy', beerId: 123456, source,
  score: 4.12, count: 70, evidence: '(4.12)\n70 Ratings', abvEvidence: '6.2% ABV',
}
const opened = new Set([123456])

test('allows an opened individual beer page that confirms identity, ABV, style and rating', () => {
  assert.equal(exactDiscoveredRating(expected, result, opened).score, 4.12)
})

test('removes a confirmed style suffix without treating editions or flavor as interchangeable', () => {
  const retail = { ...expected, beerName: 'Aurora (2026) New England IPA' }
  assert.equal(exactDiscoveredRating(retail, result, opened).score, 4.12)
  assert.equal(exactDiscoveredRating(retail, { ...result, beerName: 'Aurora Manga (2026)' }, opened), undefined)
  assert.equal(exactDiscoveredRating(retail, { ...result, beerName: 'Aurora (2025)' }, opened), undefined)
})

test('reuses verified ratings only when title, edition, producer, style and ABV are identical', () => {
  const review = { ...result, checkedOn: '2026-12-17' }
  assert.equal(reviewedRatingIndex([review])(expected).beerId, result.beerId)
  assert.equal(reviewedRatingIndex([review])({ ...expected, abv: 6.3 }), undefined)
  assert.equal(reviewedRatingIndex([review])({ ...expected, beerName: 'Aurora (2025)' }), undefined)
  const competing = { ...review, beerId: 654321, source: source.replace('123456', '654321') }
  assert.equal(reviewedRatingIndex([review, competing, review])(expected), undefined)
})

test('shares one lookup across equivalent packages and keeps retail variants separate', () => {
  const can = { ...expected, name: 'Cerveja Aurora 2026 Lata 473 ml' }
  const bottle = { ...expected, name: 'Aurora 2026 Garrafa 500 ml' }
  const fruit = { ...expected, name: 'Aurora 2026 com manga 500 ml' }
  assert.deepEqual(exactOfferGroups([can, bottle, fruit]), [[can, bottle], [fruit]])
  assert.equal(exactDiscoveredRating({ ...expected, name: 'Aurora 2025 Lata 473 ml' }, result, opened), undefined)
  assert.equal(exactDiscoveredRating({ ...expected, name: 'Aurora (Smoothie Sour - Manga)' }, result, opened), undefined)
})

test('rejects a venue, a missing page visit, a homonym, a changed edition and ABV disagreement', () => {
  for (const change of [
    { source: 'https://untappd.com/v/menu/123456' }, { brewery: 'Outra Cervejaria' },
    { beerName: 'Aurora (2025)' }, { abv: 6.3 }, { abvEvidence: '6.3% ABV' },
    { style: 'Stout' }, { evidence: '(4.41)\n70 Ratings' },
  ]) assert.equal(exactDiscoveredRating(expected, { ...result, ...change }, opened), undefined)
  assert.equal(exactDiscoveredRating(expected, result, new Set()), undefined)
})

test('matches a documented brand to its producer while keeping the releases distinct', () => {
  const retail = { ...expected, brewery: 'Roleta Russa', beerName: 'Double New England IPA', abv: 8.1,
    style: 'Double Hazy IPA', name: 'Roleta Russa - Double New England IPA - 500ml' }
  const official = { ...result, brewery: 'Cervejaria Imigração', beerName: 'Roleta Russa - Double New England IPA',
    abv: 8.1, abvEvidence: '8.1% ABV', style: 'IPA - Imperial / Double New England / Hazy' }
  assert.equal(exactDiscoveredRating(retail, official, opened)?.beerId, official.beerId)
  assert.equal(exactDiscoveredRating(retail, { ...official, beerName: 'Triple New England IPA' }, opened), undefined)
  assert.equal(exactDiscoveredRating(retail, { ...official, beerName: 'Roleta Russa - Double New England IPA (2025)' }, opened), undefined)
  assert.equal(exactDiscoveredRating(retail, { ...official, brewery: 'Cervejaria de outra origem' }, opened), undefined)
  assert.equal(exactDiscoveredRating({ ...retail, name: 'Roleta Russa - New England IPA - edição 2026' }, official, opened), undefined)
})

test('drops country and producer from a retailer prefix only when it repeats the declared producer', () => {
  const retail = { ...expected, brewery: 'Da Praça', beerName: 'Brasileira Da Praça Aurora (2026)' }
  assert.equal(exactDiscoveredRating(retail, result, opened)?.beerId, result.beerId)
  assert.equal(exactDiscoveredRating({ ...retail, beerName: 'Brasileira Aurora (2026)' }, result, opened), undefined)
  assert.equal(exactDiscoveredRating({ ...retail, beerName: 'Brasileira Da Praça Aurora (2025)' }, result, opened), undefined)
})

test('opens a plausible discovery explicitly and uses only the observation from the verified page', async () => {
  const second = { ...result, score: 4.13, count: 72, evidence: '(4.13)\n72 Ratings' }
  const outcomes = [
    { items: [result], opened: new Set() },
    { items: [second], opened },
  ]
  const calls = []
  const search = async candidates => { calls.push(candidates); return outcomes.shift() }
  const [verified] = await verifyDiscoveredBatch(search, [expected])
  assert.equal(verified.rating.score, 4.13)
  assert.equal(calls[1][0].sourceHint, source)
  const [unverified] = await verifyDiscoveredBatch(async () => ({ items: [result], opened: new Set() }), [expected])
  assert.equal(unverified.rating, undefined)
  assert.equal(unverified.reason, 'officialPage')
})

test('requires a separate recorded opening for each discovered link', async () => {
  const other = { ...expected, candidateId: 'other', beerName: 'Aurora Manga (2026)' }
  const otherResult = { ...result, candidateId: other.candidateId, beerName: other.beerName, beerId: 654321,
    source: 'https://untappd.com/b/cervejaria-da-praca-aurora-manga-2026/654321' }
  const opens = []
  const search = async candidates => {
    if (!candidates[0].sourceHint) return { items: [result, otherResult], opened: new Set() }
    assert.equal(candidates.length, 1)
    const row = candidates[0].candidateId === 'other' ? otherResult : result
    opens.push(row.beerId)
    return { items: [row], opened: new Set([row.beerId]) }
  }
  const verified = await verifyDiscoveredBatch(search, [expected, other])
  assert.deepEqual(opens, [123456, 654321])
  assert.deepEqual(verified.map(row => row.rating.beerId), opens)
})

test('matches numbered releases only when both titles carry the same series number', () => {
  const local = { ...expected, brewery: 'Backbone', beerName: '#06 New England IPA', name: 'Cerveja Backbone #06 New England IPA' }
  const official = { ...result, brewery: 'BackBone', beerName: 'BackBone - #06 - New England IPA' }
  assert.ok(exactDiscoveredRating(local, official, opened))
  for (const beerName of ['#07 New England IPA', 'New England IPA', '#06 New England IPA (2026)']) {
    assert.equal(exactDiscoveredRating({ ...local, beerName }, official, opened), undefined)
  }
  assert.equal(exactDiscoveredRating({ ...expected, name: 'Aurora (2026) #04' }, result, opened), undefined)
})

test('does not silently drop alcohol-free or gluten-free markers from a retail title', () => {
  for (const marker of ['Sem Álcool', 'Alcohol Free', 'Sem Glúten', '0,0%']) {
    assert.equal(exactDiscoveredRating({ ...expected, name: 'Aurora (2026) ' + marker }, result, opened), undefined)
  }
})

test('an omitted result retries the exact URL observed in a prior attempt without trusting the hint', async () => {
  const [verified] = await verifyDiscoveredBatch(async inputs => {
    assert.equal(inputs[0].sourceHint, source)
    return { items: [result], opened }
  }, [{ ...expected, sourceHint: source }])
  assert.equal(verified.rating?.beerId, result.beerId)
})

test('a flavour from the original shop cannot disappear when sharing a rating', () => {
  const match = { ...result, checkedOn: '2026-12-17', offerName: 'Aurora 2026 (Smoothie Sour - Banana)' }
  assert.equal(reviewedRatingIndex([match])(expected), undefined)
})

test('matches punctuation variants and retains the triple IPA subtype and release', () => {
  const local = { ...expected, beerName: 'Aurora Doesnt Fade & Snow (2026)', style: 'Triple IPA' }
  const official = { ...result, beerName: 'Aurora Doesn’t Fade and Snow (2026)', style: 'IPA - Triple' }
  assert.equal(exactDiscoveredRating(local, official, opened)?.beerId, result.beerId)
  assert.equal(exactDiscoveredRating(local, { ...official, style: 'IPA - Triple New England / Hazy' }, opened), undefined)
  assert.equal(exactDiscoveredRating(local, { ...official, beerName: 'Aurora Doesn’t Fade and Snow (2025)' }, opened), undefined)
})

test('connects the documented Leopoldina brand and preserves each grape variant', () => {
  const local = { ...expected, brewery: 'Leopoldina', style: 'Italian Grape Ale', beerName: 'Italian Grape Ale Pinot Noir' }
  const official = { ...result, brewery: 'Brewine Leopoldina', style: 'Italian Grape Ale', beerName: 'Leopoldina Italian Grape Ale Pinot Noir' }
  assert.equal(exactDiscoveredRating(local, official, opened)?.beerId, result.beerId)
  assert.equal(exactDiscoveredRating(local, { ...official, beerName: 'Leopoldina Italian Grape Ale Sauvignon Blanc' }, opened), undefined)
  assert.equal(exactDiscoveredRating(local, { ...official, brewery: 'Brewine' }, opened), undefined)
})

test('checks official pages concurrently and keeps a retry hint when one page fails', { timeout: 2500 }, async () => {
  const other = { ...expected, candidateId: 'other', beerName: 'Aurora Manga (2026)' }
  const otherResult = { ...result, candidateId: other.candidateId, beerName: other.beerName, beerId: 654321,
    source: 'https://untappd.com/b/cervejaria-da-praca-aurora-manga-2026/654321' }
  let firstStarted
  const started = new Promise(resolve => { firstStarted = resolve })
  let otherOpened
  const both = new Promise(resolve => { otherOpened = resolve })
  const search = async ([candidate]) => {
    if (!candidate.sourceHint) return { items: [result, otherResult], opened: new Set() }
    if (candidate.candidateId === other.candidateId) {
      await started
      otherOpened()
      throw new Error('Temporary source failure')
    }
    firstStarted()
    await both
    return { items: [result], opened }
  }
  const [valid, deferred] = await verifyDiscoveredBatch(search, [expected, other])
  assert.equal(valid.rating?.beerId, result.beerId)
  assert.deepEqual(deferred, { reason: 'verificationFailed', hint: otherResult.source })
})


test('matches the documented Bragantina Brown Ale without relaxing style for other beers', () => {
  const local = { ...expected, brewery: 'Bragantina', beerName: 'Brown Ale', name: 'Cerveja Bragantina - Brown Ale',
    abv: 5.5, style: 'Brown Ale' }
  const exact = { ...result, brewery: 'Cervejaria Bragantina', beerName: 'Brown Ale',
    abv: 5.5, abvEvidence: '5.5% ABV', style: 'Brown Ale - English' }
  assert.ok(exactDiscoveredRating(local, exact, opened))
  assert.equal(exactDiscoveredRating(local, { ...exact, style: 'Brown Ale - American' }, opened), undefined)
})


test('matches documented Timber and All Day names without accepting other editions', () => {
  const timber = { ...expected, brewery: 'Quinta do Malte', beerName: 'Timber Weiss',
    name: 'Cerveja Quinta do Malte Timber Weiss 600ml', abv: 4.5, style: 'Weissbier' }
  const exactTimber = { ...result, brewery: 'Quinta do Malte', beerName: 'Timber',
    abv: 4.5, abvEvidence: '4.5% ABV', style: 'Wheat Beer - Hefeweizen' }
  assert.ok(exactDiscoveredRating(timber, exactTimber, opened))
  assert.equal(exactDiscoveredRating({ ...timber, name: timber.name + ' 2026' }, exactTimber, opened), undefined)
  const allDay = { ...expected, brewery: 'Schornstein', beerName: 'All Day IPA',
    name: 'Schornstein All Day IPA 355ml', abv: 5, style: 'IPA' }
  const official = { ...result, brewery: 'Cervejaria Schornstein', beerName: 'All Day IPA',
    abv: 5, abvEvidence: '5% ABV', style: 'IPA - Session' }
  assert.ok(exactDiscoveredRating(allDay, official, opened))
  assert.equal(exactDiscoveredRating(allDay, { ...official, beerName: 'Session IPA' }, opened), undefined)
})


test('matches documented local names and preserves strength and flavor distinctions', () => {
  const bock = { ...expected, brewery: 'Schornstein', beerName: 'Chocolate com Pimenta',
    name: 'Cerveja Schornstein Chocolate com Pimenta 473 ml', abv: 7, style: 'Bock' }
  const exact = { ...result, brewery: 'Cervejaria Schornstein', beerName: 'Bock Chocolate com Pimenta',
    abv: 7, abvEvidence: '7% ABV', style: 'Chilli / Chile Beer' }
  assert.ok(exactDiscoveredRating(bock, exact, opened))
  assert.equal(exactDiscoveredRating(bock, { ...exact, beerName: 'Bock Chocolate com Pimenta e Canela' }, opened), undefined)
  const melonrise = { ...expected, brewery: 'Trilha', beerName: 'Melonrise Juicy IPA', name: 'Trilha Melonrise Juicy IPA 350ml 7%',
    abv: 7, style: 'IPA' }
  const juicy = { ...result, brewery: 'Trilha Cervejaria', beerName: 'Melonrise', abv: 7, abvEvidence: '7% ABV', style: 'IPA - American' }
  assert.ok(exactDiscoveredRating(melonrise, juicy, opened))
  assert.equal(exactDiscoveredRating({ ...melonrise, abv: 6.5 }, juicy, opened), undefined)
})


test('matches the source-backed Ardenas Pepino and Ziggy Lemon variants only', () => {
  const local = { ...expected, brewery: 'Salvador Brewing Co.', beerName: 'Ardenas Sour Pepino (Salvador)',
    abv: 3.6, style: 'Sour', name: 'Ardenas Sour Pepino (Salvador) Lata 473 ml' }
  const exact = { ...result, brewery: 'Salvador Brewing Co.', beerName: 'Ardenas Sour Pepino',
    abv: 3.6, abvEvidence: '3.6% ABV', style: 'Sour - Berliner Weisse' }
  assert.ok(exactDiscoveredRating(local, exact, opened))
  assert.equal(exactDiscoveredRating(local, { ...exact, beerName: 'Ardenas Sour Maracujá' }, opened), undefined)
  const ziggy = { ...expected, brewery: 'Zapata', beerName: 'Ziggy - Witginger Lemon',
    name: 'Zapata Ziggy - Witginger Lemon - 500ml (Cerveja Viva)', abv: 4.6, style: 'Witbier' }
  const lemon = { ...result, brewery: 'Zapata Cervejaria Rural', beerName: 'Ziggy Lemon - Witginger Lemon',
    abv: 4.6, abvEvidence: '4.6% ABV', style: 'Wheat Beer - Witbier / Blanche' }
  assert.ok(exactDiscoveredRating(ziggy, lemon, opened))
  assert.equal(exactDiscoveredRating(ziggy, { ...lemon, beerName: 'Ziggy Orange - Witspice Orange' }, opened), undefined)
})


test('matches only the documented Escafandrista 6 release', () => {
  const local = { ...expected, brewery: 'Escafandrista', beerName: '6 Sextuple',
    name: 'Escafandrista 6 Sextuple Neipa 350ml', abv: 16, style: 'Sextuple Hazy IPA' }
  const exact = { ...result, brewery: 'Cervejaria Escafandrista', beerName: '6',
    abv: 16, abvEvidence: '16% ABV', style: 'IPA - Quadruple' }
  assert.ok(exactDiscoveredRating(local, exact, opened))
  assert.equal(exactDiscoveredRating(local, { ...exact, beerName: '6 Barrel Edition' }, opened), undefined)
})
