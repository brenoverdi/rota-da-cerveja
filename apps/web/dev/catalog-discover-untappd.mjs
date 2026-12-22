import { execFile } from 'node:child_process'
import { appendFile, open, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createCodexMetadataDiscovery, createCodexRatingDiscovery, createCodexRatingSearch, untappdBeerId } from './catalog-rating-search.mjs'
import { validateSourcedRating } from './catalog-untappd.mjs'
import { createPlaywrightLookup } from './catalog-rating-browser.mjs'
import { createHtmlLookup } from './catalog-rating-html.mjs'
import { matchesCatalogOffer } from '../src/data/catalog-ratings.mjs'

const refreshInterval = 60 * 3_600_000
const recheckKnownAfter = 48 * 3_600_000
const candidatesPerSearch = 4
const maxSearches = 3

// Keep preliminary searches and individual page checks inside the same provider budget.
function limitRatingSearches() {
  let running = 0
  const queue = []
  function startNext() {
    if (running >= maxSearches || !queue.length) return
    const { task, resolve, reject } = queue.shift()
    running++
    Promise.resolve().then(task).then(resolve, reject).finally(() => {
      running--
      startNext()
    })
  }
  return task => new Promise((resolve, reject) => {
    queue.push({ task, resolve, reject })
    startNext()
  })
}
const matchingVersion = 7
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const local = resolve(root, 'apps/web/dev/catalog-untappd.local.json')
const data = resolve(root, 'apps/web/src/data')
const reviewsFile = process.env.ROTA_CATALOG_RATINGS_PATH || resolve(data, 'catalog-untappd-ratings.json')
const output = process.env.ROTA_CATALOG_DISCOVERED_RATINGS_PATH ||
  resolve(root, 'apps/web/src/data/catalog-untappd-discovered.local.json')
const runLog = output + '.runs.jsonl'
const exec = promisify(execFile)
function repairMatchText(value) {
  const original = String(value ?? '')
  if (!/[ÃÂâ]/.test(original) || [...original].some(char => char.codePointAt(0) > 255)) return original
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(original, 'latin1')) }
  catch { return original }
}
const text = value => repairMatchText(value).normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase().replace(/(?<=\p{L})['’](?=\p{L})/gu, '').replace(/&/g, ' and ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
// The producer lists Tell Me Your Troubles & Doubts at /w/all-beers-conspiracy/448559/beer.
const breweryKey = value => text(value)
  .replace(/^all beers conspiracy$/, 'all beers')
  .replace(/^bamberg bier$/, 'bamberg')
  // Leopoldina is the beer brand of Brewine Leopoldina (brewineleopoldina.com.br).
  .replace(/^brewine leopoldina$/, 'leopoldina')
  .replace(/^langerwisch bier$/, 'langerwisch')
  .replace(/^layback beer$/, 'layback')
  .replace(/^privatbrauerei kaiserdom$/, 'kaiserdom')
  .replace(/^(?:cervejaria|cerveja) (?:artesanal )?/, '')
  .replace(/\s+(?:cervejaria(?:\s+artesanal)?|brewery|brewing(?:\s+co(?:mpany)?)?|brauerei)$/, '')
// The producer lists both brands separately in https://untappd.com/imigracao/beer.
const imigracaoBrands = ['1824 imigracao', 'roleta russa']
const styleFamilies = [
  [['dortmund export', 'dortmunder export', 'lager dortmunder export'], 'dortmunder export'],
  [['italian grape ale', 'grape ale italian'], 'italian grape ale'],
  [['triple ipa', 'ipa triple'], 'triple ipa'],
  [['cold ipa', 'ipa cold'], 'cold ipa'],
  [['irish red ale', 'red ale irish'], 'irish red ale'],
  [['russian imperial stout', 'stout russian imperial'], 'russian imperial stout'],
  [['english ipa', 'ipa english'], 'english ipa'],
  [['belgian ipa', 'ipa belgian'], 'belgian ipa'],
  [['vienna lager', 'lager vienna'], 'vienna lager'],
  [['cream ale', 'cream ale american'], 'cream ale'],
  [['witbier', 'wheat beer witbier blanche'], 'witbier'],
  [['doppelbock', 'bock doppelbock'], 'doppelbock'],
  [['saison', 'farmhouse ale saison'], 'saison'],
  [['tripel', 'belgian tripel'], 'tripel'],
  [['dubbel', 'belgian dubbel'], 'dubbel'],
  [['quadrupel', 'belgian quadrupel'], 'quadrupel'],
  [['dunkel', 'lager munich dunkel'], 'dunkel'],
  [['black ipa', 'ipa black cascadian dark ale'], 'black ipa'],
  [['hazy ipa', 'neipa', 'new england ipa', 'ipa new england hazy'], 'hazy ipa'],
  [['double hazy ipa', 'double neipa', 'double new england ipa', 'ipa imperial double new england hazy'], 'double hazy ipa'],
  [['double ipa', 'imperial ipa', 'ipa imperial double'], 'double ipa'],
  [['triple hazy ipa', 'triple neipa', 'triple new england ipa', 'ipa triple new england hazy'], 'triple hazy ipa'],
  [['american ipa', 'ipa american'], 'american ipa'],
  [['american pale ale', 'pale ale american'], 'american pale ale'],
  [['west coast ipa', 'ipa west coast'], 'west coast ipa'],
  [['session ipa', 'ipa session'], 'session ipa'],
  [['sour ipa', 'ipa sour'], 'sour ipa'],
  [['pilsen', 'pilsner german', 'pilsner other'], 'pilsen'],
  [['weissbier', 'wheat beer hefeweizen'], 'weissbier'],
  [['smoothie sour', 'sour smoothie pastry'], 'smoothie sour'],
  [['fruited sour ale', 'fruited sour', 'sour fruited'], 'fruited sour'],
  [['oatmeal stout', 'stout oatmeal'], 'oatmeal stout'],
  [['stout', 'stout english'], 'stout'],
  [['dry stout', 'irish dry stout', 'stout irish dry'], 'dry stout'],
  [['imperial stout', 'stout imperial double'], 'imperial stout'],
]

function styleKey(value) {
  const key = text(value)
  return styleFamilies.find(([aliases]) => aliases.includes(key))?.[1] ?? key
}

function beerNameKey(name, style) {
  const label = text(name).replace(/\bpilsener\b/g, 'pilsner')
  const format = styleKey(style)
  if (!format) return label
  if (styleKey(label) === format) return format
  const family = styleFamilies.find(([, key]) => key === format)
  const suffixes = [...(family?.[0] ?? []), text(style)].sort((a, b) => b.length - a.length)
  const suffix = suffixes.find(value => label.endsWith(' ' + value))
  // Only ignore the confirmed style at the end of the name. Keep editions, ingredients and flavor text.
  return suffix ? label.slice(0, -suffix.length).trimEnd() : label
}

function retailerBeerName(beerName, brewery) {
  const label = text(beerName)
  const country = /^(?:brasileir[oa]|belg[ao]|alem[ao]|ingles[ae]?|holandes[ae]?|american[oa]|argentin[oa]|tchec[oa]|escoces[ae]?) /.exec(label)
  if (!country) return label.replace(/^cj /, '').replace(/ (?:gfa|lt|ln)$/, '')
  const afterCountry = label.slice(country[0].length)
  const producer = [text(brewery), breweryKey(brewery)]
    .find(value => value && afterCountry.startsWith(value + ' '))
  return producer ? afterCountry.slice(producer.length).trimStart() : label
}

function beerIdentity({ beerName, brewery, abv, style }, retail = false) {
  let label = retail ? retailerBeerName(beerName, brewery) : text(beerName)
  const producer = breweryKey(brewery)
  // BackBone includes its brand in numbered releases on Untappd. The number remains mandatory.
  if (producer === 'leopoldina') label = label.replace(/^leopoldina (?=\S)/, '')
  if (producer === 'backbone') label = label.replace(/^backbone (?=\d+ )/, '')
  const brand = imigracaoBrands.find(value => producer === value ||
    (producer === 'imigracao' && label.startsWith(value + ' ')))
  let name = beerNameKey(brand && label.startsWith(brand + ' ') ? label.slice(brand.length).trimStart() : label, style)
  let format = styleKey(style)
  // Both sources describe Timber as the 4.5% Weiss. "Weiss" is a style suffix for this label.
  if (producer === 'quinta do malte' && abv === 4.5 && format === 'weissbier' && name === 'timber weiss') name = 'timber'
  // Match the All Day IPA only. Schornstein also sells a different label called Session IPA.
  if (producer === 'schornstein' && abv === 5 && ['all day', 'all day ipa'].includes(label) &&
      ['ipa', 'session ipa'].includes(format)) {
    name = 'all day ipa'
    format = 'session ipa'
  }
  // Bragantina's product sheet calls the 5.5% Brown Ale an English-style beer.
  if (producer === 'bragantina' && name === 'brown ale' && abv === 5.5 && format === 'brown ale') format = 'brown ale english'
  // Compare the brewer's documented label and strength to the category used on the individual Untappd page.
  if (producer === 'schornstein' && abv === 7 &&
      ['chocolate com pimenta', 'bock chocolate com pimenta'].includes(name) &&
      ['bock', 'chilli chile beer'].includes(format)) {
    name = 'chocolate com pimenta'
    format = 'bock chocolate pimenta'
  }
  if (producer === 'trilha' && abv === 7 && ['melonrise', 'melonrise juicy ipa'].includes(label) &&
      ['ipa', 'american ipa', 'juicy ipa'].includes(format)) {
    name = 'melonrise'
    format = 'melonrise juicy ipa'
  }
  if (abv === 4.9 && ['quilmes', 'cerveceria y malteria quilmes'].includes(producer) &&
      ['clasica', 'classica', 'quilmes classica'].includes(name) &&
      ['lager', 'lager american', 'american lager'].includes(format)) {
    return ['quilmes', 'clasica', abv, 'american lager']
  }
  // The Salvador store links this 3.6% cucumber edition directly to the Berliner Weisse listing.
  if (producer === 'salvador' && abv === 3.6 &&
      ['ardenas sour pepino', 'ardenas sour pepino salvador'].includes(label) &&
      ['sour', 'sour berliner weisse', 'berliner weisse'].includes(format)) {
    return [producer, 'ardenas pepino', abv, 'berliner weisse']
  }
  // The shop and the individual beer page agree on the Zapata Lemon recipe, 4.6% and 12 IBU.
  if (['zapata', 'zapata cervejaria rural'].includes(producer) && abv === 4.6 &&
      ['ziggy witginger lemon', 'ziggy lemon witginger lemon'].includes(label) &&
      ['witbier', 'wheat beer witbier blanche'].includes(format)) {
    return ['zapata', 'ziggy lemon witginger', abv, 'witbier']
  }
  // The Escafandrista anniversary edition uses the same four hop varieties in the retailer and Untappd descriptions.
  if (producer === 'escafandrista' && abv === 16 && ['6', '6 sextuple'].includes(label) &&
      ['sextuple hazy ipa', 'ipa quadruple'].includes(format)) {
    return [producer, '6 sextuple', abv, 'sextuple hazy ipa']
  }
  // The EAP menu and the individual Untappd page identify the same Salvador and Escafandrista collaboration.
  if (producer === 'salvador' && abv === 8 &&
      ['collab com escafandrista frogman double new england ipa', 'frogman'].includes(label) &&
      ['double hazy ipa', 'ipa imperial double new england hazy'].includes(format)) {
    return [producer, 'frogman escafandrista', abv, 'double hazy ipa']
  }
  // The retailer and the individual Untappd pages agree on these two Delta labels and their strengths.
  if (['delta', 'delta brew co'].includes(producer) &&
      ((name === 'snapback' && abv === 8.8 && format === 'double hazy ipa') ||
       (name === 'gym and juice' && abv === 6.5 && format === 'hazy ipa'))) {
    return ['delta', name, abv, format]
  }
  // The retailer's Cheesecake Sour Ale is the 3.8% Cheese Cake listed by Veterana.
  if (['veterana', 'veterana cerveja artesanal'].includes(producer) && abv === 3.8 &&
      ['cheesecake sour ale', 'cheese cake'].includes(label) && ['sour', 'sour other'].includes(format)) {
    return ['veterana', 'cheesecake', abv, 'sour']
  }
  if (name && producer && format && Number.isFinite(abv)) return [brand ?? producer, name, abv, format]
}

function preservesRetailVariant(candidate, reference) {
  const raw = String(candidate.name ?? '')
  const title = text(reference.beerName)
  const numbers = value => Array.from(value.matchAll(/#\s*(\d+)\b/g), m => m[1])
  if (numbers(raw).some(number => !numbers(reference.beerName).includes(number))) return false
  for (const variant of [/\b(?:sem alcool|alcohol free|non alcoholic|zero alcool|0 0)\b/, /\b(?:sem gluten|gluten free)\b/]) {
    if (variant.test(text(raw)) && !variant.test(title)) return false
  }
  const markers = text(raw).match(/\b(?:lote|batch|safra|edicao|vintage|vol|versao|release)\s+\d+\b/g) ?? []
  if (markers.some(marker => !(' ' + title + ' ').includes(' ' + marker + ' '))) return false
  const confirmedFrogman = untappdBeerId(reference.source) === 7721780 &&
    /salvador.*escafandrista.*frogman/i.test(raw) &&
    breweryKey(reference.brewery) === 'salvador' && title === 'frogman' && reference.abv === 8
  if (/\b(?:collab|colabora[cç][aã]o)\b/i.test(raw) && !confirmedFrogman &&
      !title.includes('collab') && !String(reference.brewery).includes(' / ')) return false
  const years = raw.match(/\b(?:19|20)\d{2}\b/g) ?? []
  if (years.some(year => !title.split(' ').includes(year))) return false
  const flavor = /\((?:smoothie\s+sour|pastry\s+sour|fruit\s+sour)\s*[-–—:]\s*([^()]+)\)/i.exec(raw)?.[1]
  return !flavor || title.includes(text(flavor))
}

export function reviewedRatingIndex(reviews) {
  const matches = new Map()
  for (const review of reviews) {
    const identity = beerIdentity(review)
    if (review.needsReview || review.statusUntappd === 'revisao' || review.collaboration || !preservesRetailVariant({ name: review.offerName }, review) || !identity || untappdBeerId(review.source) !== review.beerId || !review.checkedOn ||
        !(review.score > 0 && review.score <= 5 && Number.isSafeInteger(review.count) && review.count >= 10)) continue
    const key = JSON.stringify(identity)
    const previous = matches.get(key)
    // Keep an ambiguous identity in the index so later offers cannot inherit either rating.
    if (previous === null || (previous && previous.beerId !== review.beerId)) matches.set(key, null)
    else if (!previous || review.checkedOn > previous.checkedOn) matches.set(key, review)
  }
  return candidate => {
    const match = matches.get(JSON.stringify(beerIdentity(candidate, true)))
    return match && preservesRetailVariant(candidate, match) ? match : undefined
  }
}

function assessDiscoveredRating(candidate, row, opened) {
  const expected = beerIdentity(candidate, true)
  const actual = beerIdentity(row)
  if (row.candidateId !== candidate.candidateId || !actual) return { reason: 'identity' }
  if (!expected) {
    // A hit cannot supply its own missing corroboration. Keep the link for independent review.
    if (!candidate.brewery || breweryKey(candidate.brewery) !== breweryKey(row.brewery) ||
        retailerBeerName(candidate.beerName, candidate.brewery) !== text(row.beerName) ||
        (candidate.abv != null && candidate.abv !== row.abv) ||
        (candidate.style && styleKey(candidate.style) !== styleKey(row.style)) ||
        !preservesRetailVariant(candidate, row) || !opened.has(row.beerId) ||
        untappdBeerId(row.source) !== row.beerId) return { reason: 'identity' }
    return { reason: 'metadataRequired', hint: row.source }
  }
  const mismatch = expected.findIndex((value, index) => value !== actual[index])
  if (mismatch !== -1) return { reason: ['producer', 'title', 'abv', 'style'][mismatch] }
  if (!preservesRetailVariant(candidate, row)) return { reason: 'edition' }
  if (untappdBeerId(row.source) !== row.beerId || !opened.has(row.beerId)) return { reason: 'officialPage' }

  const abv = /^\s*(\d{1,2}(?:[.,]\d+)?)\s*%\s*ABV\s*$/i.exec(row.abvEvidence)?.[1]
  if (abv === undefined || Number(abv.replace(',', '.')) !== row.abv) return { reason: 'abvEvidence' }
  const verified = validateSourcedRating(row, row, opened)
  if (!verified || verified.count < 10) return { reason: 'ratingEvidence' }
  const { beerId, beerName, brewery, source } = row
  return { rating: { beerId, beerName, brewery, source: source.replace('https://www.untappd.com/', 'https://untappd.com/'), ...verified, abv: candidate.abv, style: candidate.style } }
}

export function exactDiscoveredRating(candidate, row, opened) {
  return assessDiscoveredRating(candidate, row, opened).rating
}

export async function verifyDiscoveredBatch(search, candidates) {
  const inputs = candidates.map(({ candidateId, query, beerName, brewery, abv, style, sourceHint, rejectedBeerId }) => {
    const brand = imigracaoBrands.find(value => value === breweryKey(brewery))
    const cleanName = retailerBeerName(beerName, brewery)
    const searchQuery = cleanName !== text(beerName) ? brewery + ' ' + cleanName : query
    return { candidateId, query: searchQuery, beerName: cleanName, brewery, abv, style,
      ...(untappdBeerId(sourceHint) && { sourceHint }),
      ...(rejectedBeerId && { rejectedBeerId }),
      ...(breweryKey(brewery) === 'all beers' && { producerHint: 'All Beers Conspiracy' }),
      ...(brand && { producerHint: 'Cervejaria Imigração' }) }
  })
  const { items, opened } = await search(inputs)
  const result = []
  const pending = []
  for (const [index, candidate] of candidates.entries()) {
    const found = items.filter(row => row.candidateId === candidate.candidateId)
    const pinned = untappdBeerId(inputs[index].sourceHint)
    if (pinned && found.length === 1 && found[0].beerId !== pinned) {
      result.push({ reason: 'verificationFailed', hint: inputs[index].sourceHint })
      continue
    }
    const observation = found.length === 1 ? assessDiscoveredRating(candidate, found[0], opened)
      : { reason: found.length ? 'multipleResults' : 'unreported' }
    if (observation.reason && found.length === 1 && untappdBeerId(found[0].source) === found[0].beerId &&
        opened.has(found[0].beerId)) observation.hint = found[0].source
    if (observation.reason === 'officialPage' && untappdBeerId(found[0].source) === found[0].beerId) {
      observation.hint = found[0].source
    }
    result.push(observation)
    if (observation.reason === 'officialPage' && untappdBeerId(found[0].source) === found[0].beerId) {
      pending.push({ index, input: { ...inputs[index], sourceHint: found[0].source }, beerId: found[0].beerId })
    }
  }
  await Promise.all(pending.map(async ({ index, input, beerId }) => {
    // Each page gets its own recorded opening. A slow page need not delay another candidate.
    const checked = await search([input]).catch(() => undefined)
    if (!checked) {
      result[index] = { reason: 'verificationFailed', hint: input.sourceHint }
      return
    }
    const found = checked.items.filter(row => row.candidateId === input.candidateId)
    if (found.length === 1 && found[0].beerId === beerId) {
      result[index] = { ...assessDiscoveredRating(candidates[index], found[0], checked.opened), hint: input.sourceHint }
    }
  }))
  return result
}

async function readState() {
  try {
    return { updates: {}, ...JSON.parse(await readFile(output, 'utf8')) }
  } catch (issue) {
    if (issue.code === 'ENOENT') return { matches: {}, attempted: {}, updates: {} }
    throw issue
  }
}

export async function replaceStateFile(temporary, destination, move = rename, wait = pause) {
  for (let attempt = 0; ; attempt++) {
    try {
      await move(temporary, destination)
      return
    } catch (error) {
      // Windows can briefly lock the destination while the API or another process reads it.
      if (attempt === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(error?.code)) throw error
      await wait(100 * 2 ** attempt)
    }
  }
}

async function saveState(state) {
  const temporary = output + '.' + process.pid + '.tmp'
  await writeFile(temporary, JSON.stringify(state, null, 2) + '\n', 'utf8')
  try {
    await replaceStateFile(temporary, output)
  } finally {
    await unlink(temporary).catch(() => undefined)
  }
}

export function exactOfferGroups(offers) {
  const groups = new Map()
  for (const offer of offers) {
    const identity = beerIdentity(offer, true)
    if (!identity) { groups.set(offer.candidateId ?? Symbol(), [offer]); continue }
    // Keep retail variants that mention different ingredients, releases or other wording separate.
    const variant = text(offer.name).replace(/^(?:cerveja|chopp) /, '')
      .replace(/\b\d+\s*(?:ml|cl)\b/g, '').replace(/\b(?:lata|garrafa|long neck)\b/g, '').replace(/\s+/g, ' ').trim()
    const key = JSON.stringify([identity, variant, Boolean(offer.imageUrl), Boolean(offer.excluded),
      Boolean(offer.solo), untappdBeerId(offer.sourceHint)])
    const group = groups.get(key)
    if (group) group.push(offer)
    else groups.set(key, [offer])
  }
  return [...groups.values()]
}

// A 72-hour deadline schedules revalidation. It does not erase the last
// confirmed observation or turn a successful refresh into a new discovery.
export function ratingCoverage(rows, now) {
  const counted = new Set()
  let withScore = 0, overdue = 0
  for (const { rating } of rows) {
    if (!rating || rating.needsReview || rating.statusUntappd === 'revisao' ||
        !Number.isFinite(rating.score) || rating.score <= 0 || rating.score > 5 ||
        !Number.isSafeInteger(rating.count) || rating.count < 1 ||
        !rating.beerId || untappdBeerId(rating.source) !== rating.beerId) continue
    const verified = rating.verifiedAt ?? Date.parse(rating.checkedOn)
    if (!Number.isFinite(verified) || verified > now) continue
    counted.add(rating.beerId)
    withScore++
    if (now - verified >= 72 * 3600000) overdue++
  }
  return { counted, withScore, overdue, remaining: rows.length - withScore }
}

export function planCensus(rows, state, now, { retryUnreported = false } = {}) {
  const known = new Map()
  const pending = []
  const reused = []
  const lookup = reviewedRatingIndex([...Object.values(state.manual), ...Object.values(state.matches)])
  const missing = { brewery: 0, style: 0, abv: 0, image: 0 }
  const { counted, withScore, overdue } = ratingCoverage(rows, now)
  const summary = { missing, underReview: 0, activeLabels: rows.length, withId: 0, withScore, overdue, withoutId: 0, insufficientMetadata: 0, excluded: 0 }
  for (const row of rows) {
    const provisional = row.rating?.needsReview || row.rating?.statusUntappd === 'revisao'
    if (provisional) summary.underReview++
    if (row.rating?.beerId && !provisional) {
      summary.withId++
      const entry = row.evidence.map(o => [state.manual[o.url], state.matches[o.url]]
        .find(m => m?.beerId === row.rating.beerId && !m.needsReview && m.statusUntappd !== 'revisao' && matchesCatalogOffer(o, m))).find(Boolean)
      if (!entry || untappdBeerId(entry.source) !== entry.beerId) {
        summary.excluded++
        continue
      }
      const last = state.updates[entry.beerId]
      const checkedAt = Math.max(last?.verifiedAt || 0, entry.verifiedAt || 0,
        Date.parse(entry.checkedOn) || 0, Date.parse(last?.checkedOn) || 0)
      // A failed attempt never advances freshness. Reserve time to recover before hour 72.
      // Older successful checkpoints scheduled a 60h wait. Preserve backoff for actual failures.
      const retryAt = last?.attemptedAt && last.attemptedAt > checkedAt
        ? last.nextAt ?? last.attemptedAt + 3600000 : 0
      if ((!row.rating.score || now - checkedAt >= recheckKnownAfter) && now >= retryAt) {
        known.set(entry.beerId, { ...entry, ...row.rating, checkedAt })
      }
      continue
    }
    if (!provisional) summary.withoutId++
    if (!row.evidence.length) { summary.excluded++; continue }
    if (!row.brewery) missing.brewery++
    if (!row.style) missing.style++
    if (!Number.isFinite(row.abv)) missing.abv++
    if (!row.evidence.some(o => o.imageUrl)) missing.image++
    if (!row.brewery || !row.style || !Number.isFinite(row.abv) || !row.evidence.some(o => o.imageUrl)) {
      summary.insufficientMetadata++
    }
    for (const offer of row.evidence) {
      if (offer.discoveryExcluded) summary.excluded++
      const candidate = { excluded: offer.discoveryExcluded, candidateId: offer.id, name: offer.name, url: offer.url, indexedAt: offer.indexedAt,
        imageUrl: offer.imageUrl, brewery: row.brewery, beerName: row.beer, query: row.query, style: row.style, abv: row.abv }
      const review = !offer.discoveryExcluded && offer.imageUrl && lookup(candidate)
      if (review && !state.manual[offer.url] && !state.matches[offer.url]) {
        reused.push({ offer, review })
        continue
      }
      const last = state.attempted[offer.id]
      const same = last && ['query', 'name', 'imageUrl', 'abv', 'style'].every(field => candidate[field] === last[field])
      // An omitted row may be a batch failure. Give complete offers one focused pass
      // before the next cycle, behind all first attempts. Incomplete identities need store evidence.
      const solo = Boolean(same && last.reason === 'unreported' && !last.solo &&
        !candidate.excluded && candidate.imageUrl && beerIdentity(candidate, true) &&
        now - last.time < refreshInterval)
      // Reconsider previously observed links once after a matching fix. Re-open the page for fresh evidence.
      const importedHint = provisional && row.rating.beerId && untappdBeerId(row.rating.source) === row.rating.beerId
        ? row.rating.source : undefined
      const revisedMatch = same && last.matchingVersion !== matchingVersion &&
        (['title', 'producer', 'style'].includes(last.reason) || (importedHint && last.reason === 'unreported'))
      const retryHint = ((same && (revisedMatch || ['officialPage', 'verificationFailed'].includes(last.reason))) || (last?.reason === 'metadataRequired' && last.name === candidate.name && last.imageUrl === candidate.imageUrl && last.query === candidate.query)) && untappdBeerId(last.hint) ? last.hint : undefined
      // A provisional import is a search lead only. Verify the page and the full identity anew.
      const sourceHint = retryHint ?? importedHint
      // Isolated retry only when a batch omitted a candidate. Provider failures retain their backoff.
      const soloDelay = retryUnreported ? 3600000 : 6 * 3600000
      const due = same && (solo ? last.time + soloDelay : last.nextAt ?? last.time + refreshInterval)
      if (same && now < due && !(revisedMatch && sourceHint)) continue
      pending.push({ ...candidate, sourceHint, solo: solo || Boolean(sourceHint), last: same ? last.time : 0 })
    }
  }
  // Reopen previous leads first when the store supplied missing metadata. Never use a hint as a rating.
  const priority = offer => !beerIdentity(offer, true) ? 3 : offer.sourceHint ? 0 : offer.solo ? 2 : 1
  // Sorting equally old candidates by producer lets one search reuse brewery context.
  pending.sort((a, b) => priority(a) - priority(b) || a.last - b.last || text(a.brewery).localeCompare(text(b.brewery)) ||
    b.indexedAt.localeCompare(a.indexedAt))
  const refresh = [...known.values()].sort((a, b) => Number(!!a.score && a.checkedAt + 72 * 3600000 > now) - Number(!!b.score && b.checkedAt + 72 * 3600000 > now) || (state.updates[a.beerId]?.attemptedAt || 0) - (state.updates[b.beerId]?.attemptedAt || 0) || a.checkedAt - b.checkedAt)
  // Every label stays in the census. Only spend a search when the verifier can accept a result.
  const groups = exactOfferGroups(pending)
  const eligible = groups.filter(([offer]) => !offer.excluded && offer.imageUrl && beerIdentity(offer, true))
  return { refresh, groups, eligible, reused, summary, counted }
}

export async function discoverWithFallback(batch, direct, search) {
  const results = []
  const missing = []
  for (const [index, candidate] of batch.entries()) {
    const cleanName = retailerBeerName(candidate.beerName, candidate.brewery)
    const query = [candidate.brewery, cleanName].filter(Boolean).join(' ')
    const row = await direct({ ...candidate, query }).catch(() => undefined)
    const assessed = row && assessDiscoveredRating(candidate, { ...row, candidateId: candidate.candidateId }, new Set([row.beerId]))
    if (assessed?.rating || assessed?.reason === 'metadataRequired') results[index] = { ...assessed, via: 'html' }
    else {
      // If the browser read a nonmatching hint, use the model to find a different ficha.
      // Re-reading the same URL with another client cannot repair an identity mismatch.
      const pinned = untappdBeerId(candidate.sourceHint)
      const lookup = row && pinned === row.beerId ? { ...candidate, sourceHint: undefined, rejectedBeerId: pinned } : candidate
      missing.push({ index, candidate: lookup })
    }
  }
  if (missing.length && !search) {
    for (const { index } of missing) results[index] = { reason: 'unreported', via: 'html' }
  } else if (missing.length) {
    const values = await verifyDiscoveredBatch(search, missing.map(x => x.candidate))
      .catch(() => missing.map(() => ({ reason: 'searchFailed' })))
    missing.forEach(({ index }, i) => { results[index] = { ...values[i], via: 'llm' } })
  }
  return results
}

function knownRating(match, { items, opened }) {
  const valid = items.filter(row => row.beerId === match.beerId && row.count >= 10 &&
    (match.abv == null || row.abv === match.abv) &&
    (!match.style || styleKey(row.style) === styleKey(match.style)))
    .map(row => validateSourcedRating(row, match, opened)).filter(Boolean)
  return valid.length === 1 ? valid[0] : undefined
}

export async function checkKnownBatch(matches, direct, search) {
  const results = new Map()
  const pending = []
  for (const match of matches) {
    const row = await direct(match).catch(() => undefined)
    const rating = row && knownRating(match, { items: [row], opened: new Set([row.beerId]) })
    if (rating) results.set(match.beerId, { rating, via: 'html' })
    else pending.push(match)
  }
  if (pending.length) {
    // One model session for several IDs. Each ID still needs its own confirmed page and evidence.
    const response = await search?.(pending).catch(() => undefined)
    for (const match of pending) {
      const rating = response && knownRating(match, response)
      results.set(match.beerId, rating ? { rating, via: 'llm' }
        : { reason: response || !search ? 'unverified' : 'searchFailed' })
    }
  }
  return matches.map(match => results.get(match.beerId))
}

export async function checkKnown(match, direct, search) {
  return (await checkKnownBatch([match], direct, search))[0]
}

async function census() {
  const tsx = resolve(root, 'apps/api/node_modules/tsx/dist/cli.mjs')
  const script = resolve(root, 'apps/api/src/scripts/untappd-queries.ts')
  const api = resolve(root, 'apps/api')
  const storefront = process.argv.includes('--public')
  const options = storefront ? ['--require', resolve(api, 'node_modules/dotenv/config.js')] : []
  const args = [tsx, script, '--census', '--in-stock', '--evidence', '--compact']
  if (storefront) args.push('--public')
  let stdout
  for (let attempt = 0; ; attempt++) {
    try {
      ({ stdout } = await exec(process.execPath, [...options, ...args], {
        cwd: storefront ? api : root, timeout: 90000, windowsHide: true, maxBuffer: 32 * 1024 * 1024,
      }))
      break
    } catch (issue) {
      // The public queue depends on the database for visibility. Retry without dropping those checks.
      if (!storefront || attempt === 2 || !String(issue.stderr).includes("Can't reach database server")) throw issue
      await pause(5000 * (attempt + 1))
    }
  }
  const rows = JSON.parse(stdout)
  if (!rows.length) throw new Error('Sem estoque confirmado para auditar. Confira a última coleta.')
  return rows
}

export function recordDiscovery(state, group, result, stats, now) {
  const reason = group[0].excluded ? 'manualReview' : result.reason || (!group[0].imageUrl ? 'missingImage' : undefined)
  const retry = ['searchFailed', 'verificationFailed', 'officialPage'].includes(reason)
  const outcome = reason || 'matched'
  stats.outcomes[outcome] = (stats.outcomes[outcome] || 0) + 1
  if (result.rating) stats[result.via]++
  for (const offer of group) {
    const { candidateId, query, name, imageUrl, abv, style } = offer
    const previous = state.attempted[candidateId]
    const failures = !reason ? 0 : previous?.reason === reason ? (previous.failures || 0) + 1 : 1
    const delay = retry ? Math.min(12, 2 ** Math.min(failures - 1, 4)) * 3600000 : refreshInterval
    state.attempted[candidateId] = { time: now, nextAt: now + delay, query, name, imageUrl, abv, style,
      matchingVersion, reason: imageUrl ? outcome : 'missingImage', solo: Boolean(offer.solo), failures, via: result.via, hint: result.hint }
    if (!result.rating || offer.excluded || !imageUrl || !preservesRetailVariant(offer, result.rating)) continue
    state.matches[offer.url] = { ...result.rating, offerName: name, offerImageUrl: imageUrl,
      verifiedAt: now, checkedOn: new Date(now).toISOString().slice(0, 10) }
    stats.newLinks++
  }
}

export function takeDiscoveryBatch(queued) {
  // The model can open a small batch of known URLs together. Keep these out
  // of broad searches and preserve isolated retries for omitted text queries.
  if (queued[0]?.[0].sourceHint) {
    const end = queued.slice(0, candidatesPerSearch).findIndex(([candidate]) => !candidate.sourceHint)
    return queued.splice(0, end < 0 ? candidatesPerSearch : end)
  }
  const size = queued[0]?.[0].solo ? 1 : candidatesPerSearch
  const nextSolo = queued.slice(0, size).findIndex(([candidate]) => candidate.solo)
  return queued.splice(0, nextSolo > 0 ? nextSolo : size)
}

async function enrichCatalogMetadata(state, limit, settings, now, schedule) {
  const api = resolve(root, 'apps/api')
  const attempted = state.metadataAttempts ??= {}
  const recent = Object.entries(attempted).filter(([, until]) => until > now).map(([url]) => url)
  const task = exec(process.execPath, [
    '--require', resolve(api, 'node_modules/dotenv/config.js'),
    resolve(api, 'node_modules/tsx/dist/cli.mjs'), resolve(api, 'src/scripts/untappd-metadata.ts'), String(limit),
  ], { cwd: api, timeout: 240_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
  task.child.stdin.on('error', () => {})
  task.child.stdin.end(JSON.stringify(recent))
  const { stdout } = await task
  const { observations, candidates, outcomes } = JSON.parse(stdout)
  const unresolved = candidates.filter(candidate => !observations[candidate.source]).slice(0, 4)
  const proposed = await (settings && unresolved.length ? schedule(() => createCodexMetadataDiscovery(settings)(unresolved)) : Promise.resolve([]))
    .catch(() => [])
  return { observations, candidates, outcomes, proposed, now }
}

async function applyCatalogMetadata(state, result) {
  if (!result) return
  const { observations, candidates, outcomes, proposed, now } = result
  const metadata = state.metadata ??= {}
  for (const [url, entry] of Object.entries(observations)) {
    const previous = metadata[url]
    metadata[url] = previous?.fingerprint === entry.fingerprint ? { ...previous, ...entry } : entry
  }
  for (const candidate of candidates) state.metadataAttempts[candidate.source] = now + 24 * 3600000
  // Only verified fields from the individual offer feed the catalog.
  const proposals = state.metadataProposals ??= {}
  for (const row of proposed) proposals[row.candidateId] = { ...row, observedAt: new Date().toISOString() }
  await saveState(state)
  console.log('Metadados: ' + JSON.stringify({
    inspected: candidates.length, offersEnriched: Object.keys(observations).length, llmProposals: proposed.length, outcomes,
  }))
}

export function reconcileDraftMatches(rows, state, draft, now) {
  let imported = 0
  for (const row of rows) for (const offer of row.evidence) {
    const entry = draft.matches?.[offer.url]
    if (!entry || entry.needsReview || entry.statusUntappd === 'revisao' || offer.discoveryExcluded ||
        !matchesCatalogOffer(offer, entry) || state.manual?.[offer.url]) continue
    const observed = entry.verifiedAt
    if (!Number.isFinite(observed) || observed > now || now - observed >= 72 * 3600000) continue
    const current = state.matches[offer.url]
    if ((row.rating?.beerId && row.rating.beerId !== entry.beerId) ||
        (current && (current.beerId !== entry.beerId || (current.verifiedAt ?? 0) >= observed))) continue

    // Only the current public inventory admits a draft. Recheck all fields against that exact offer.
    const candidate = { candidateId: offer.id, name: offer.name, beerName: row.beer, brewery: row.brewery,
      style: row.style, abv: row.abv }
    const identity = beerIdentity(candidate, true)
    const sourceIdentity = beerIdentity(entry)
    if (!identity || !sourceIdentity || identity.some((value, i) => value !== sourceIdentity[i]) ||
        !preservesRetailVariant(candidate, entry) || untappdBeerId(entry.source) !== entry.beerId ||
        !Number.isFinite(entry.score) || entry.score <= 0 || entry.score > 5 ||
        !Number.isSafeInteger(entry.count) || entry.count < 10) continue
    state.matches[offer.url] = entry
    imported++
  }
  return imported
}

async function runCycle(settings, limit, reuseOnly, audit) {
  const start = Date.now()
  const state = await readState()
  const schedule = limitRatingSearches()
  let metadataTask
  let completedMetadata
  const metadataFlag = process.argv.find(arg => arg.startsWith('--metadata-limit='))
  if (!audit && !reuseOnly && metadataFlag) {
    const amount = Number(metadataFlag.split('=')[1])
    if (!Number.isInteger(amount) || amount < 1 || amount > 100) throw Error('Limite de metadados inválido.')
    console.log('Conferindo metadados em paralelo à busca de notas.')
    metadataTask = enrichCatalogMetadata(state, amount, settings, start, schedule)
      .then(result => { completedMetadata = result })
      .catch(() => { console.warn('Conferência de metadados indisponível neste ciclo. Continuando com as notas.') })
  }
  async function flushMetadata() {
    if (!completedMetadata) return
    const result = completedMetadata
    completedMetadata = undefined
    await applyCatalogMetadata(state, result)
  }
  const manual = await readFile(reviewsFile, 'utf8').then(JSON.parse).catch(issue => {
    if (issue.code === 'ENOENT' && process.env.ROTA_CATALOG_RATINGS_PATH) return {}
    throw issue
  })
  let rows = await census()
  const draftFile = process.argv.find(arg => arg.startsWith('--draft-file='))?.slice('--draft-file='.length)
  if (draftFile && !audit && process.argv.includes('--public')) {
    const draft = await readFile(draftFile, 'utf8').then(JSON.parse).catch(() => undefined)
    const imported = draft ? reconcileDraftMatches(rows, { ...state, manual }, draft, Date.now()) : 0
    if (imported) {
      await saveState(state)
      console.log('Observações do rascunho conciliadas com o estoque público: ' + imported)
      rows = await census()
    }
  }
  const plan = planCensus(rows, { ...state, manual }, start, {
    retryUnreported: process.argv.includes('--retry-unreported'),
  })
  const { summary, refresh, eligible: groups, reused, counted } = plan
  const stats = { ...summary, deferredGroups: plan.groups.length - groups.length, startedAt: new Date(start).toISOString(), dueDiscovery: groups.length,
    dueRefresh: refresh.length, soloRetries: groups.filter(([offer]) => offer.solo).length, reused: reused.length, processed: 0, newLinks: 0, checked: 0, failedChecks: 0,
    html: 0, llm: 0, notesByMethod: { playwright: 0, llm: 0 }, checksByMethod: { playwright: 0, llm: 0 }, changes: [], outcomes: {} }
  console.log('Censo Untappd: ' + JSON.stringify(stats))
  if (audit) return
  for (const { offer, review } of reused) {
    state.matches[offer.url] = { ...review, offerName: offer.name, offerImageUrl: offer.imageUrl }
  }
  if (reused.length) await saveState(state)
  if (!reuseOnly) {
    const browser = createPlaywrightLookup({
      onUnavailable: reason => console.warn('Playwright indisponível nesta rodada (' + reason + ').' +
        (settings ? ' Consultando o fallback configurado.' : ' As fichas sem evidência continuarão pendentes.')),
    })
    const direct = createHtmlLookup({
      allowed: true, gapMs: 0, request: browser.request,
      accept: (candidate, row) => {
        const check = assessDiscoveredRating(candidate, { ...row, candidateId: candidate.candidateId }, new Set([row.beerId]))
        return Boolean(check.rating || check.reason === 'metadataRequired')
      },
    })
    try {
      const findRatings = settings && createCodexRatingDiscovery(settings)
      const refreshRating = settings && createCodexRatingSearch(settings)
      const discovery = findRatings && (items => schedule(() => findRatings(items)))
      const lookup = refreshRating && (items => schedule(() => refreshRating(items)))
      const queued = groups.slice(0, limit)
      const known = refresh.slice(0, limit)
      const deadline = start + 45 * 60_000
      let failures = 0
      const inFlight = new Map()
      // Keep browser work queued while model responses are pending. limitRatingSearches
      // still caps the model at three calls and the browser still uses one paced tab.
      const maxWorkers = maxSearches * 2
      function countNote(rating, via) {
        const method = via === 'html' ? 'playwright' : 'llm'
        statNote(method, rating.beerId)
      }
      function statNote(method, beerId) {
        if (counted.has(beerId)) return
        counted.add(beerId)
        stats.notesByMethod[method]++
      }
      function fill() {
        while (inFlight.size < maxWorkers && Date.now() < deadline && failures < maxSearches) {
          const slot = Symbol()
          // Reserve one slot for known IDs while both queues have work.
          if (known.length && (!queued.length || ![...inFlight.values()].some(job => job.refresh))) {
            const matches = known.splice(0, 4)
            const done = checkKnownBatch(matches, direct, lookup).then(results => ({ slot, matches, results }))
            inFlight.set(slot, { done, refresh: true })
          } else if (queued.length) {
            const batch = takeDiscoveryBatch(queued)
            const done = discoverWithFallback(batch.map(([candidate]) => candidate), direct, discovery)
              .then(results => ({ slot, batch, results }))
            inFlight.set(slot, { done, refresh: false })
          } else break
        }
      }
      fill()
      while (inFlight.size) {
        // Only this loop writes the checkpoint. Faster searches free a slot without waiting for slower ones.
        const { slot, matches, batch, results } = await Promise.race([...inFlight.values()].map(job => job.done))
        inFlight.delete(slot)
        const now = Date.now()
        failures = results.every(item => item.reason === 'searchFailed') ? failures + 1 : 0
        if (batch) {
          for (const [index, group] of batch.entries()) {
            const previous = stats.newLinks
            const result = results[index]
            recordDiscovery(state, group, result, stats, now)
            if (stats.newLinks > previous) countNote(result.rating, result.via)
            stats.processed++
          }
        } else for (const [index, match] of matches.entries()) {
          const { rating, reason, via } = results[index]
          const id = match.beerId
          const update = { ...state.updates[id], attemptedAt: now, reason, via,
            nextAt: now + (rating || (!match.score && reason === 'unverified') ? recheckKnownAfter : 3 * 3600000) }
          if (rating) {
            if (!counted.has(id)) stats.newLinks++
            stats.checked++
            stats[via]++
            stats.checksByMethod[via === 'html' ? 'playwright' : 'llm']++
            statNote(via === 'html' ? 'playwright' : 'llm', id)
            if (match.score && rating.score !== match.score) stats.changes.push({ beerId: id, before: match.score, after: rating.score })
            Object.assign(update, rating, { verifiedAt: now, checkedOn: new Date(now).toISOString().slice(0, 10) })
          } else stats.failedChecks++
          state.updates[id] = update
        }
        await saveState(state)
        await flushMetadata()
        if (!inFlight.size || stats.processed % 6 === 0) {
          console.log('Progresso Untappd: ' + JSON.stringify({ processed: stats.processed, checked: stats.checked, newLinks: stats.newLinks, notesByMethod: stats.notesByMethod, checksByMethod: stats.checksByMethod, outcomes: stats.outcomes }))
        }
        fill()
      }
    } finally {
      await browser.close()
    }
  }
  await metadataTask
  await flushMetadata()
  stats.finishedAt = new Date().toISOString()
  const after = await census()
  const finished = Date.now()
  stats.unprocessed = groups.length - stats.processed + refresh.length - stats.checked - stats.failedChecks
  const coverage = ratingCoverage(after, finished)
  stats.remaining = coverage.remaining
  stats.withScoreAfter = coverage.withScore
  stats.overdueAfter = coverage.overdue
  await appendFile(runLog, JSON.stringify(stats) + '\n')
  console.log('Fim Untappd: ' + JSON.stringify(stats))
  if (stats.outcomes.searchFailed || stats.outcomes.verificationFailed || stats.failedChecks) process.exitCode = 1
  return stats
}

async function runLocked(settings, limit, reuseOnly, audit) {
  if (audit) return runCycle(settings, limit, false, true)
  const lock = process.env.ROTA_CATALOG_LOCK_PATH || output + '.lock'
  const handle = await open(lock, 'wx').catch(async error => {
    if (error.code !== 'EEXIST') throw error
    const owner = Number(await readFile(lock, 'utf8'))
    if (Number.isSafeInteger(owner) && owner > 0) {
      try { process.kill(owner, 0) } catch (issue) {
        if (issue.code === 'ESRCH') {
          await unlink(lock)
          return open(lock, 'wx')
        }
      }
    }
    throw new Error('Uma atualização de notas já está ativa.')
  })
  try {
    await handle.writeFile(String(process.pid))
    return await runCycle(settings, limit, reuseOnly, false)
  } finally {
    await handle.close()
    await unlink(lock)
  }
}

async function main() {
  const audit = process.argv.includes('--audit')
  const reuseOnly = process.argv.includes('--reuse-only')
  const browserOnly = process.argv.includes('--browser-only')
  const settings = audit || reuseOnly || browserOnly
    ? undefined : JSON.parse((await readFile(local, 'utf8')).replace(/^\uFEFF/, ''))
  if (settings && !settings.enabled) throw new Error('Consulta local desativada.')
  const maximum = process.argv.find(arg => arg.startsWith('--discovery-limit='))?.split('=')[1]
  const limit = Number(maximum ?? 360)
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Limite inválido.')
  const watch = process.argv.includes('--watch')
  do {
    let delay = 15 * 60_000
    try {
      process.exitCode = 0
      const result = await runLocked(settings, limit, reuseOnly, audit)
      if (result?.unprocessed > 0 && result.processed > 0 && result.processed > (result.outcomes.searchFailed ?? 0)) {
        delay = 60_000
      }
    } catch (error) {
      if (!watch) throw error
      if (String(error.stderr ?? error.message).includes("Can't reach database server")) {
        delay = 60_000
        console.warn('PostgreSQL local indisponível. Nova tentativa em um minuto.')
      } else {
        console.error('A coleta será retomada pelo último checkpoint. ' + error.message.split('\n')[0])
      }
    }
    if (watch) await pause(delay)
  } while (watch)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(issue => {
    console.error(issue.message)
    process.exitCode = 1
  })
}
