import { createRequire } from 'node:module'
import { setTimeout as wait } from 'node:timers/promises'
import { untappdBeerId } from './catalog-rating-search.mjs'

// The catalog API already supplies the HTML parser used by the shop collectors.
const { load } = createRequire(new URL('../../api/package.json', import.meta.url))('cheerio')
const origin = 'https://untappd.com'
const clean = value => value.replace(/\s+/g, ' ').trim()

export function parseBeerPage(html, source) {
  const beerId = untappdBeerId(source)
  if (!beerId) return
  const $ = load(html)
  const canonical = $('link[rel="canonical"]').attr('href') || $('meta[property="og:url"]').attr('content')
  if (untappdBeerId(canonical) !== beerId) return
  // Check-ins and related beers have independent ratings on the same page.
  const publicCard = $('.box.b_info').filter((_, el) => $(el).find('.top .basic .name > h1').length === 1)
  const legacyCard = $('.beer-page .beer, .beer-details .beer, .beer').filter((_, el) => $(el).find('h1').length === 1)
  if (publicCard.length > 1 || (!publicCard.length && legacyCard.length !== 1)) return

  const root = publicCard.length ? publicCard.find('.top .basic .name') : legacyCard
  const details = root.closest('.beer-page, .beer-details, .box').first()
  const stats = publicCard.length ? publicCard.find('.details').filter((_, el) => $(el).find('.abv').length === 1)
    : root.find('.abv').length ? root : details
  if (root.length !== 1 || stats.length !== 1) return
  function one(scope, selector) {
    const node = scope.find(selector)
    return node.length === 1 ? clean(node.text()) : ''
  }
  const beerName = one(root, 'h1')
  const brewery = one(root, '.brewery a')
  const style = one(root, '.style')
  const abvEvidence = one(stats, '.abv')
  const abvText = /^(\d{1,2}(?:[.,]\d+)?)\s*%\s*ABV$/i.exec(abvEvidence)
  const scoreText = /^\(?(\d[.,]\d{1,2})\)?$/.exec(one(stats, '.num'))
  const countText = /^([\d,.\s]+)\s+Ratings?$/i.exec(one(stats, '.raters'))
  if (!beerName || !brewery || !style || !abvText || !scoreText || !countText) return
  const count = Number(countText[1].replace(/\D/g, ''))
  const score = Number(scoreText[1].replace(',', '.'))
  if (!Number.isSafeInteger(count) || count < 10 || score <= 0 || score > 5) return
  return { beerId, beerName, brewery, style, source: canonical, abv: Number(abvText[1].replace(',', '.')),
    abvEvidence, score, count, evidence: '(' + scoreText[1] + ') ' + countText[0] }
}

export function createHtmlLookup({ allowed = false, request = fetch, gapMs = 2500, accept } = {}) {
  let blockedUntil = 0
  let next = 0
  async function get(url, redirected = false) {
    if (!allowed || Date.now() < blockedUntil || new URL(url).origin !== origin) return
    const slot = Math.max(next, Date.now())
    next = slot + gapMs
    if (slot > Date.now()) await wait(slot - Date.now())
    if (Date.now() < blockedUntil) return
    const response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'RotaDaCerveja/1.0', Accept: 'text/html' } })
    if ([301, 302, 307, 308].includes(response.status)) {
      // Short /beer/ID links resolve to the canonical product. Never follow a search
      // redirect or switch host, ID or edition. A second redirect is inconclusive.
      await response.body?.cancel()
      const beerId = untappdBeerId(url)
      const location = response.headers.get('location')
      if (redirected || !beerId || !location) return
      let target
      try { target = new URL(location, url) } catch { return }
      if (target.origin !== origin || target.href === url || untappdBeerId(target.href) !== beerId) return
      return get(target.href, true)
    }
    if ([401, 403, 429].includes(response.status)) {
      const after = response.headers.get('retry-after')
      const until = Number.isFinite(Number(after)) ? Date.now() + Number(after) * 1000 : Date.parse(after)
      blockedUntil = Math.max(Date.now() + 3600000, until || 0)
      return
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return
    let size = 0
    const chunks = []
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > 3_000_000) return
      chunks.push(chunk)
    }
    return Buffer.concat(chunks).toString('utf8')
  }
  return async input => {
    if (!allowed) return
    const pinned = input.source || input.sourceHint
    if (pinned) {
      if (!untappdBeerId(pinned)) return
      const html = await get(pinned.replace('https://www.untappd.com/', origin + '/'))
      return html ? parseBeerPage(html, pinned) : undefined
    }
    const html = await get(origin + '/search?q=' + encodeURIComponent(input.query) + '&type=beer')
    if (!html) return
    const $ = load(html)
    const links = new Map()
    for (const node of $('.beer-item .name a[href]')) {
      const source = new URL($(node).attr('href'), origin).href.replace('https://www.untappd.com/', origin + '/')
      const id = untappdBeerId(source)
      if (id) links.set(id, source)
    }
    // A broad search is inconclusive. Small result sets can be verified one edition at a time.
    if (!links.size || links.size > (accept ? 3 : 1)) return
    const matches = []
    for (const source of links.values()) {
      const page = await get(source)
      // A second plausible edition cannot be ruled out if a result could not be read.
      if (!page) return
      const row = parseBeerPage(page, source)
      if (!row) return
      if (!accept || accept(input, row)) matches.push(row)
    }
    if (matches.length === 1) return matches[0]

  }
}
