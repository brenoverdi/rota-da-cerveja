import { createRequire } from 'node:module'
import { setTimeout as wait } from 'node:timers/promises'
import { untappdBeerId } from './catalog-rating-search.mjs'

const require = createRequire(new URL('../../api/package.json', import.meta.url))
const browserOrigin = 'https://untappd.com'
const documentPath = /^\/(?:search\/?|(?:b\/[^/]+|beer)\/\d+\/?)$/

function publicBeerPage(value) {
  const url = new URL(value)
  return url.origin === browserOrigin && !url.username && !url.password && documentPath.test(url.pathname)
}

export function createPlaywrightLookup({ onUnavailable = () => {}, gapMs = 2500 } = {}) {
  let browser
  let page
  let ready
  let tail = Promise.resolve()
  let disabled = false
  let transientFailures = 0
  let retryAfter = 0
  let next = 0

  async function start() {
    const { chromium } = require('playwright')
    browser = await chromium.launch({ headless: true, timeout: 15_000 })
    page = await browser.newPage()
    // Reuse a single tab. The only top-level documents are public search and individual beer pages.
    await page.route('**/*', route => {
      const request = route.request()
      if (request.isNavigationRequest() && request.frame() === page.mainFrame() && !publicBeerPage(request.url())) {
        return route.abort()
      }
      return route.continue()
    })
  }

  async function navigate(url) {
    if (disabled || Date.now() < retryAfter || !publicBeerPage(url)) return new Response(null, { status: 503 })
    try {
      ready ??= start()
      await ready
      const delay = next - Date.now()
      if (delay > 0) await wait(delay)
      next = Date.now() + gapMs
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 })
      const pinned = untappdBeerId(url)
      if (!response || !publicBeerPage(page.url()) || (pinned && untappdBeerId(page.url()) !== pinned)) {
        return new Response(null, { status: 502 })
      }
      const status = response.status()
      transientFailures = 0
      if ([401, 403, 429].includes(status) || /^(?:just a moment|access denied|attention required)/i.test(await page.title())) {
        disabled = true
        onUnavailable([401, 403, 429].includes(status) ? 'HTTP ' + status : 'página de verificação')
        return new Response(null, { status: [401, 403, 429].includes(status) ? status : 403 })
      }
      if (!response.ok()) return new Response(null, { status: status >= 400 && status <= 599 ? status : 502 })
      if (new URL(url).pathname.replace(/\/$/, '') === '/search') {
        // Search results can appear after the initial document. Continue to the fallback when the result list stays empty.
        await page.locator('.beer-item a[href*="/b/"]').first().waitFor({ state: 'attached', timeout: 3500 })
          .catch(() => undefined)
      }
      const html = await page.content()
      if (Buffer.byteLength(html) > 3_000_000) return new Response(null, { status: 413 })
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    } catch (issue) {
      // A single slow navigation only falls back for that candidate. An explicit
      // block above remains definitive for the whole round.
      if (!page) {
        disabled = true
        onUnavailable(issue?.name || 'falha ao iniciar o navegador')
      } else {
        transientFailures++
        retryAfter = Date.now() + (transientFailures >= 3 ? 120_000 : 5000)
        if (transientFailures === 3) onUnavailable('três falhas de navegação; nova tentativa em dois minutos')
      }
      return new Response(null, { status: 503 })
    }
  }

  return {
    request(url) {
      const result = tail.then(() => navigate(url))
      tail = result.then(() => undefined, () => undefined)
      return result
    },
    async close() {
      if (browser) await browser.close().catch(() => undefined)
    },
  }
}
