import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { matchesCatalogOffer } from '../src/data/catalog-ratings.mjs'
import { untappdBeerId } from './catalog-rating-search.mjs'

const hour = 60 * 60 * 1000
const retentionMs = 24 * hour
const refreshMs = 6 * hour
const retryMs = hour
const batchSize = 6

function normalise(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : ''
}

export function validateSourcedRating(row, match, opened) {
  if (
    row?.beerId !== match.beerId ||
    !opened.has(match.beerId) ||
    untappdBeerId(row.source) !== match.beerId ||
    untappdBeerId(match.source) !== match.beerId ||
    normalise(row.beerName) !== normalise(match.beerName) ||
    normalise(row.brewery) !== normalise(match.brewery) ||
    !Number.isFinite(row.score) ||
    row.score <= 0 ||
    row.score > 5 ||
    !Number.isSafeInteger(row.count) ||
    row.count < Math.max(match.count ?? 1, 1)
  ) return undefined

  // Check that the copied rating and count agree with the structured values.
  const evidence = typeof row.evidence === 'string' && row.evidence.length < 240 ? row.evidence : ''
  const pair = evidence.match(/(?:^|[^\d.,])(\d[.,]\d{1,2})\s*\)?\s+([\d.,\u00a0 ]+)\s+(?:ratings?|avaliaç(?:ão|ões))\b/i)
  if (!pair || Number(pair[1].replace(',', '.')) !== row.score || Number(pair[2].replace(/\D/g, '')) !== row.count) return undefined
  return { score: row.score, count: row.count }
}

export function createUntappdRatings({ readMatches, search, now = Date.now }) {
  const cache = new Map()
  const attemptedAt = new Map()
  let inFlight
  let nextAttempt = 0
  let closed = false
  let status = 'pending'

  async function refresh() {
    try {
      const matches = await readMatches()
      const eligible = [...matches.values()]
        .filter(match => now() - (attemptedAt.get(match.beerId) ?? -Infinity) >= refreshMs)
        .sort((a, b) => (attemptedAt.get(a.beerId) ?? -Infinity) - (attemptedAt.get(b.beerId) ?? -Infinity))
      const batch = eligible.slice(0, batchSize)
      if (!batch.length || closed) return
      const { items, opened } = await search(batch)
      if (closed) return

      const checkedAt = now()
      for (const match of batch) {
        attemptedAt.set(match.beerId, checkedAt)
        const valid = items.map(row => validateSourcedRating(row, match, opened)).filter(Boolean)
        if (valid.length !== 1) continue
        cache.set(match.beerId, {
          ...valid[0],
          checkedOn: new Date(checkedAt).toISOString().slice(0, 10),
          expiresAt: checkedAt + retentionMs,
        })
      }
      status = cache.size ? 'verified' : 'without-evidence'
    } catch {
      status = 'unavailable'
    } finally {
      nextAttempt = now() + retryMs
    }
  }

  return {
    refreshIfDue() {
      if (!inFlight && !closed && now() >= nextAttempt) inFlight = refresh().finally(() => { inFlight = undefined })
      return inFlight
    },
    read() {
      for (const [id, rating] of cache) if (rating.expiresAt <= now()) cache.delete(id)
      return { status, ratings: Object.fromEntries(cache) }
    },
    close() {
      closed = true
      cache.clear()
    },
  }
}

async function readJson(path) {
  return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''))
}

export function catalogUntappdRatings() {
  return {
    name: 'rota-catalog-untappd-ratings',
    apply: 'serve',
    async configureServer(server) {
      // Only the scheduled worker owns provider calls. Vite reads the same verified results as the API.
      const file = process.env.ROTA_CATALOG_DISCOVERED_RATINGS_PATH ||
        resolve(server.config.root, 'src/data/catalog-untappd-discovered.local.json')
      server.middlewares.use('/__rota/untappd-ratings', async (request, response, next) => {
        if (request.method !== 'GET' || request.url !== '/') return next()
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.setHeader('Cache-Control', 'no-store')
        const state = await readJson(file).catch(() => undefined)
        const ratings = {}
        for (const [id, entry] of Object.entries(state?.updates ?? {})) {
          const expiresAt = (entry.verifiedAt || Date.parse(entry.checkedOn)) + 72 * hour
          if (expiresAt > Date.now() && entry.score > 0 && entry.score <= 5 && entry.count >= 10) {
            ratings[id] = { score: entry.score, count: entry.count, checkedOn: entry.checkedOn, expiresAt }
          }
        }
        response.end(JSON.stringify({ status: state ? 'scheduled' : 'unavailable', ratings }))
      })
    },
  }
}
