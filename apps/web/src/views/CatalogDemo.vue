<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import api from '@/services/api'
import BeerPhoto from '@/components/catalog/BeerPhoto.vue'
import CatalogMenus from '@/components/catalog/CatalogMenus.vue'
import UntappdRating from '@/components/catalog/UntappdRating.vue'
import PremiumPromos from '@/components/catalog/PremiumPromos.vue'
import RotaHeader from '@/components/catalog/RotaHeader.vue'
import StoreLogo from '@/components/catalog/StoreLogo.vue'
import { useCatalogPreferences } from '@/components/catalog/catalog-preferences'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const quota = ref(null)
const premium = computed(() => auth.isLoggedIn && quota.value?.premium === true)
function updated(value) {
  if (!Number.isFinite(Date.parse(value))) return 'Horário de atualização indisponível'
  return 'Atualizado em ' + new Date(value).toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo', dateStyle:'short', timeStyle:'short' }) + ' (Brasília)'
}
const { preferences, panel, arrivals, unread, alertIssue, canNotify, save, follow, toggle, toggleNotifications } = useCatalogPreferences(premium)
const results = ref({ labels: [], shops: [], total: 0, pageSize: 12 })
const page = ref(1)
const searched = ref(false)
const totalPages = computed(() => Math.max(1, Math.ceil((results.value.cardCount ?? results.value.total) / results.value.pageSize)))
const displayedCards = computed(() => searched.value
  ? results.value.labels.slice((page.value - 1) * results.value.pageSize, page.value * results.value.pageSize)
  : results.value.labels)
const selectedEditions = ref({})
const displayedLabels = computed(() => displayedCards.value.map(card => {
  if (!card.otherEditions?.length) return card
  const editions = [card, ...card.otherEditions]
  const selected = editions.find(item => item.id === selectedEditions.value[card.id]) ?? card
  return { ...selected, cardId: card.id, editions }
}))

function editionName(item, editions) {
  const strength = item.abv != null ? abvFormat.format(item.abv) + '% ABV' : 'A confirmar'
  const ambiguous = editions.some(other => other.id !== item.id && other.abv === item.abv && other.edition === item.edition)
  return [item.edition, strength, ambiguous && item.volumeMl ? item.volumeMl + ' ml' : null,
    ambiguous ? item.shops[0]?.name : null].filter(Boolean).join(' · ')
}
const detail = ref(null)

const query = ref('')
const shopId = ref('')
const sort = ref('featured')
const emptyFilters = { style: '', brewery: '', stock: 'all', minPrice: '', maxPrice: '', minAbv: '', maxAbv: '', volumeMl: '', ratingMin: '', addedDays: '', deals: false }
const advanced = ref(false)
const filters = ref({ ...emptyFilters })
const lastSearch = ref({})
const sortOptions = [
  ['featured', 'Relevância'], ['latest', 'Novidades'], ['sale-start', 'Início da venda'],
  ['price', 'Menor preço'], ['price-desc', 'Maior preço'], ['name', 'Nome do rótulo'],
  ['brewery', 'Cervejaria'], ['shop', 'Loja'], ['style', 'Estilo'],
  ['untappd', 'Nota do Untappd', true], ['discount', 'Maior desconto'],
  ['abv', 'Menor ABV'], ['abv-desc', 'Maior ABV'], ['rating-value', 'Nota por real', true],
  ['popularity', 'Mais avaliações'], ['price-liter', 'Menor preço por litro'], ['price-drop', 'Queda de preço recente'],
]
const loading = ref(true)
const opening = ref(false)

const error = ref('')
const now = ref(Date.now())
const liveRatings = ref({})
const activeId = computed(() => typeof route.query.rotulo === 'string' ? route.query.rotulo : '')
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const clock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const abvFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const stockLabels = { in_stock: 'Em estoque', out_of_stock: 'Esgotada', unknown: 'Estoque não informado' }

const waitSeconds = computed(() => quota.value?.blockedUntil
  ? Math.max(0, Math.ceil((Date.parse(quota.value.blockedUntil) - now.value) / 1000))
  : 0)
const resumesAt = computed(() => waitSeconds.value ? clock.format(new Date(quota.value.blockedUntil)) : '')
const appliedFilters = computed(() => {
  const active = lastSearch.value
  const labels = []
  if (active.query?.trim()) labels.push('Busca por “' + active.query.trim() + '”')
  if (active.shopId) {
    const shop = results.value.shops.find(item => item.id === active.shopId)
    if (shop) labels.push(shop.name)
  }
  if (active.style) labels.push(active.style)
  if (active.brewery) labels.push(active.brewery)
  const extra = ['minPrice', 'maxPrice', 'minAbv', 'maxAbv', 'volumeMl', 'ratingMin', 'addedDays', 'deals']
    .filter(key => active[key] !== undefined).length
  if (extra) labels.push(extra === 1 ? '1 filtro adicional' : extra + ' filtros adicionais')
  return labels
})
const filterCount = computed(() => Object.entries(filters.value).filter(([key, value]) => value !== emptyFilters[key]).length)
const savedIds = computed(() => new Set(preferences.value.wishlist.map(label => label.id)))
const coverageNote = computed(() => {
  const rows = results.value.labels
  if (!rows.length) return ''
  if (lastSearch.value.sort === 'sale-start' && !rows.some(label => label.saleStartsAt)) return 'As lojas da seleção não informaram o início das vendas.'
  if (lastSearch.value.sort === 'discount' && !rows.some(label => label.discountPercent)) return 'Nenhum desconto verificável nesta seleção.'
  if (lastSearch.value.sort === 'price-drop' && !rows.some(label => label.lastPriceDropAt)) return 'Ainda não registramos quedas de preço nesta seleção.'
  return ''
})
let titleBefore
let clockTimer
let ratingTimer

function scoreFor(rating, useIndexedScore = false) {
  if (!rating) return null
  const fresh = liveRatings.value[rating.beerId]
  if (fresh && fresh.expiresAt > now.value && fresh.rejected) return null
  const value = !useIndexedScore && fresh && fresh.expiresAt > now.value ? fresh : rating
  if (!Number.isFinite(value.score) || value.score <= 0 || value.score > 5 || !Number.isInteger(value.count) || value.count <= 0) return null
  return { ...rating, ...value }
}

function catalogScore(rating) {
  return scoreFor(rating, ['untappd', 'rating-value', 'popularity'].includes(lastSearch.value.sort) || lastSearch.value.ratingMin !== undefined)
}

function openLabelText(label) {
  return label.shopCount > 1 ? 'Em ' + label.shopCount + ' lojas, ver ofertas' : 'Ver oferta'
}

function handleError(issue) {
  if (issue.quota) quota.value = issue.quota
  error.value = issue.status === 429 ? '' : issue.message
}

async function observeRatings() {
  if (!import.meta.env.DEV) return
  try {
    const response = await fetch('/__rota/untappd-ratings', { cache: 'no-store' })
    if (response.ok) liveRatings.value = (await response.json()).ratings ?? {}
  } catch {
    // Reviewed notes from the API remain visible when the local refresh service is offline.
  }
}

async function loadPage(next = 1, reset = false) {
  loading.value = true
  error.value = ''
  try {
    const data = await api.getRetailCatalog(next)
    if (reset) {
      searched.value = false
      lastSearch.value = {}
      query.value = ''
      shopId.value = ''
      sort.value = 'featured'
      filters.value = { ...emptyFilters }
      advanced.value = false
    }
    results.value = data
    page.value = data.page
    if (!activeId.value || !quota.value) quota.value = data.quota
  } catch (issue) {
    handleError(issue)
  } finally {
    loading.value = false
  }
}

async function changePage(next) {
  if (loading.value || next < 1 || next > totalPages.value || next === page.value) return
  // Browsing either the catalog or an existing search must not consume another quota action.
  if (searched.value) page.value = next
  else await loadPage(next)
  document.getElementById('catalog-title')?.focus()
}

async function applySearch(body) {
  if (waitSeconds.value || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const data = await api.searchRetailCatalog(body)
    try {
      const choice = JSON.parse(localStorage.getItem('rota.cookies.v1'))
      if (choice?.preferences && choice.until > Date.now()) localStorage.setItem('rota.filters', JSON.stringify(filters.value))
    } catch { /* Optional storage may be blocked. */ }
    lastSearch.value = body
    searched.value = true
    page.value = 1
    results.value = data
    quota.value = data.quota
  } catch (issue) {
    handleError(issue)
  } finally {
    loading.value = false
  }
}

function search() {
  const body = { query: query.value, shopId: shopId.value, sort: sort.value }
  for (const [key, value] of Object.entries(filters.value)) {
    if (key === 'ratingMin' && !quota.value?.premium) continue
    if (value !== '' && value !== emptyFilters[key]) body[key] = value
  }
  return applySearch(body)
}

async function reorder() {
  await applySearch({ ...lastSearch.value, sort: sort.value })
  sort.value = lastSearch.value.sort ?? 'featured'
}

async function browseShop(id) {
  panel.value = ''
  shopId.value = id
  if (activeId.value) await router.push({ name: 'RetailCatalog', hash: '#catalogo' })
  await search()
}

watch(activeId, async (id, _previous, onCleanup) => {
  detail.value = null
  error.value = ''
  opening.value = Boolean(id)
  if (!id) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const data = await api.openRetailLabel(id)
    quota.value = data.quota
    if (current) detail.value = data
  } catch (issue) {
    if (current) handleError(issue)
  } finally {
    if (current) opening.value = false
  }
}, { immediate: true })

watch([() => route.query.painel, () => premium.value], async ([next, signedIn]) => {
  if (!signedIn || !['wishlist', 'alerts'].includes(next)) return
  if (panel.value !== next) toggle(next)
  await router.replace({ query: { ...route.query, painel: undefined } })
  await nextTick()
  document.getElementById('catalog-' + next)?.focus()
}, { immediate: true })

onMounted(() => {
  titleBefore = document.title
  document.title = 'Rota da Cerveja | Compare preços de cervejas artesanais'
  try {
    const choice = JSON.parse(localStorage.getItem('rota.cookies.v1'))
    if (choice?.preferences && choice.until > Date.now()) {
      const saved = JSON.parse(localStorage.getItem('rota.filters'))
      for (const key of Object.keys(emptyFilters)) if (key !== 'ratingMin' && saved?.[key] != null) filters.value[key] = saved[key]
      advanced.value = !!saved
    }
  } catch { /* Use defaults. */ }
  loadPage()
  observeRatings()
  clockTimer = window.setInterval(() => { now.value = Date.now() }, 1000)
  ratingTimer = window.setInterval(observeRatings, 15 * 60 * 1000)
})

onUnmounted(() => {
  document.title = titleBefore
  window.clearInterval(clockTimer)
  window.clearInterval(ratingTimer)
})
</script>

<template>
  <div class="rota">
    <RotaHeader>
      <CatalogMenus
        :panel="panel" :shops="results.shops" :wishlist="preferences.wishlist"
        :following="preferences.following" :arrivals="arrivals" :unread="unread" :alert-issue="alertIssue"
        :can-notify="canNotify" :notifications="preferences.notifications" :signed-in="premium"
        @toggle="toggle" @browse="browseShop" @follow="follow"
        @save="save" @notifications="toggleNotifications" />
    </RotaHeader>

    <main>
      <section v-if="!activeId" class="hero">
        <div class="frame hero-inner">
          <div class="hero-copy">
            <h1>Encontre sua próxima <em>cerveja.</em></h1>
            <p>Compare preços de cervejas artesanais e veja quais lojas têm o rótulo que você procura.</p>
          </div>
          <img class="hero-art" src="/rota-degustacao.jpg" width="1536" height="1024" alt="" fetchpriority="high">
        </div>
      </section>

      <section v-if="!activeId" class="frame search-area" aria-label="Busca de cervejas">
        <form class="search-panel" @submit.prevent="search">
          <label class="query-field">
            <span>Rótulo ou cervejaria</span>
            <input v-model="query" type="search" maxlength="120" placeholder="Ex. Estigma, Dogma, IPA">
          </label>
          <label>
            <span>Lojas</span>
            <select v-model="shopId">
              <option value="">Todas as lojas</option>
              <option v-for="shop in results.shops" :key="shop.id" :value="shop.id">{{ shop.name }}</option>
            </select>
          </label>
          <div class="search-actions">
            <button type="button" class="filter-toggle" aria-controls="catalog-filters" :aria-expanded="advanced" @click="advanced = !advanced">
              Filtros <span v-if="filterCount">({{ filterCount }})</span>
            </button>
            <button type="submit" class="solid" :disabled="loading || !!waitSeconds">{{ loading ? 'Carregando…' : 'Buscar' }}</button>
          </div>
          <fieldset v-show="advanced" id="catalog-filters" class="filter-panel">
            <legend>Filtros adicionais</legend>
            <label>
              <span>Estilo</span>
              <select v-model="filters.style">
                <option value="">Todos</option>
                <option v-for="style in results.facets?.styles" :key="style">{{ style }}</option>
              </select>
            </label>
            <label>
              <span>Cervejaria</span>
              <select v-model="filters.brewery">
                <option value="">Todas</option>
                <option v-for="brewery in results.facets?.breweries" :key="brewery">{{ brewery }}</option>
              </select>
            </label>
            <label>
              <span>Embalagem</span>
              <select v-model="filters.volumeMl">
                <option value="">Todos os volumes</option>
                <option v-for="volume in results.facets?.volumes" :key="volume" :value="volume">{{ volume }} ml</option>
              </select>
            </label>
            <label><span>Preço mínimo (R$)</span><input v-model="filters.minPrice" type="number" step=".01" min="0"></label>
            <label><span>Preço máximo (R$)</span><input v-model="filters.maxPrice" type="number" step=".01" min="0"></label>
            <label><span>ABV mínimo (%)</span><input v-model="filters.minAbv" type="number" step=".1" min="0" max="100"></label>
            <label><span>ABV máximo (%)</span><input v-model="filters.maxAbv" type="number" step=".1" min="0" max="100"></label>
            <label>
              <span>Nota mínima no Untappd · Premium</span>
              <select v-model="filters.ratingMin" :disabled="!quota?.premium">
                <option value="">Todas</option>
                <option :value="3">3,0 ou mais</option>
                <option :value="3.5">3,5 ou mais</option>
                <option :value="4">4,0 ou mais</option>
                <option :value="4.25">4,25 ou mais</option>
                <option :value="4.5">4,5 ou mais</option>
              </select>
            </label>
            <label>
              <span>Novidades</span>
              <select v-model="filters.addedDays">
                <option value="">Qualquer data</option>
                <option value="7">Últimos 7 dias</option>
                <option value="30">Últimos 30 dias</option>
              </select>
            </label>
            <label class="deal-filter"><input v-model="filters.deals" type="checkbox"> Só com desconto</label>
            <button type="button" class="clear-filters" @click="filters = { ...emptyFilters }">Limpar filtros adicionais</button>
          </fieldset>
        </form>
      </section>

      <div class="frame catalog-main" :class="{ 'detail-main': activeId }">
        <div v-if="waitSeconds" class="quota-line blocked" role="status">
          <span><strong>Limite temporário atingido.</strong> Você pode consultar novamente às {{ resumesAt }}.</span>
          <RouterLink to="/premium">Ver Premium ↗</RouterLink>
        </div>
        <p v-if="error" class="alert" role="alert">{{ error }}</p>

        <template v-if="activeId">
          <RouterLink class="back" :to="{ name: 'RetailCatalog', hash: '#catalogo' }">← Voltar aos rótulos</RouterLink>
          <p v-if="opening" class="empty" role="status">Abrindo a ficha…</p>
          <div v-else-if="detail" class="detail" id="ficha">
            <div class="detail-intro">
              <div class="beer-image detail-image">
                <BeerPhoto :src="detail.label.imageUrl" width="360" height="360" />
              </div>
              <div class="detail-title">
                <p v-if="detail.label.brewery" class="brewer">{{ detail.label.brewery }}</p>
                <h1>{{ detail.label.name }}</h1>
                <p v-if="detail.label.edition && !detail.label.name.includes(detail.label.edition)" class="edition">Edição {{ detail.label.edition }}</p>
                <p v-if="detail.label.style || detail.label.abv != null" class="facts">
                  {{ [detail.label.style, detail.label.abv != null ? abvFormat.format(detail.label.abv) + '% ABV' : null].filter(Boolean).join(' · ') }}
                </p>
                <div class="details-actions">
                  <UntappdRating v-if="scoreFor(detail.label.rating)" :rating="scoreFor(detail.label.rating)" full />
                  <button v-if="premium" type="button" class="filter-toggle" :aria-pressed="savedIds.has(detail.label.id)" @click="save(detail.label)">
                    {{ savedIds.has(detail.label.id) ? '♥ Na wishlist' : '♡ Salvar na wishlist' }}
                  </button>
                </div>
              </div>
            </div>

            <div class="compare-heading">
              <h2>Onde comprar</h2>
            </div>
            <p v-if="detail.label.presentations.some(p => p.hiddenOffers)" class="upsell">
              O plano gratuito mostra as duas ofertas mais caras deste rótulo. <a href="/premium">Veja todos os preços com o Premium</a>.
            </p>
            <section v-for="presentation in detail.label.presentations" :key="presentation.id" class="presentation">
              <h3 v-if="presentation.container || presentation.volumeMl">
                {{ [presentation.container, presentation.volumeMl ? presentation.volumeMl + ' ml' : null].filter(Boolean).join(' · ') }}
              </h3>
              <div class="offer-grid">
                <article v-for="offer in presentation.offers" :key="offer.id" class="offer">
                  <p class="seller"><StoreLogo :src="offer.shopLogoUrl" width="40" height="31" />{{ offer.shop }}</p>
                  <p class="unit-price">{{ money.format(offer.price) }} <small>/ unidade</small></p>
                  <small class="price-time">{{ updated(offer.lastCheckedAt) }}</small>
                  <p v-if="offer.regularPrice" class="muted"><s>{{ money.format(offer.regularPrice) }}</s> antes do desconto</p>
                  <p class="stock" :class="offer.stock">{{ stockLabels[offer.stock] }}</p>
                  <a class="store-button" :href="'/ir/' + detail.label.id + '/' + offer.id"
                    target="_blank" :rel="offer.sponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer'"
                    :aria-label="'Ir para ' + offer.shop + ' em nova aba'">Ir para a loja ↗</a>
                  <small class="price-time">Confirme o preço final, o frete e a disponibilidade na loja.</small>
                </article>
              </div>
              <p v-if="presentation.hiddenOffers" class="upsell">
                {{ presentation.hiddenOffers }} {{ presentation.hiddenOffers === 1 ? 'oferta adicional' : 'ofertas adicionais' }} no Premium.
                <RouterLink to="/premium">Ver plano ↗</RouterLink>
              </p>
            </section>
          </div>
        </template>

        <section v-else id="catalogo" aria-labelledby="catalog-title">
          <div class="results-heading">
            <div>
              <h2 id="catalog-title" tabindex="-1">Cervejas</h2>
            </div>
            <div class="results-controls">
              <span v-if="results.collectedAt" class="result-count" aria-live="polite">
                {{ results.total }}
                {{ results.total === 1 ? 'rótulo' : 'rótulos' }}
              </span>
              <label class="sort-control">
                <span>Ordenar por</span>
                <select v-model="sort" :disabled="loading || !!waitSeconds" @change="reorder">
                  <option v-for="[value, title, premium] in sortOptions" :key="value" :value="value" :disabled="premium && !quota?.premium">
                    {{ title }}{{ premium ? ' · Premium' : '' }}
                  </option>
                </select>
              </label>
            </div>
          </div>

          <div v-if="appliedFilters.length" class="applied-filters">
            <ul aria-label="Filtros aplicados">
              <li v-for="label in appliedFilters" :key="label">{{ label }}</li>
            </ul>
            <button type="button" class="filter-toggle" :disabled="loading" @click="loadPage(1, true)">Limpar busca</button>
          </div>
          <PremiumPromos :has-premium="!!quota?.premium" />
          <p v-if="coverageNote" class="muted filter-notice" role="status">{{ coverageNote }}</p>
          <p v-if="loading && !results.labels.length" class="empty" role="status">Carregando cervejas…</p>
          <div v-if="results.labels.length" class="beer-grid" :aria-busy="loading">
            <article v-for="label in displayedLabels" :key="label.cardId ?? label.id" class="beer-card">
              <div class="beer-image">
                <BeerPhoto :key="label.id" :src="label.imageUrl" width="240" height="240" loading="lazy" />
                <button
v-if="premium" type="button" class="heart-button" :aria-pressed="savedIds.has(label.id)"
                  :aria-label="(savedIds.has(label.id) ? 'Remover ' : 'Salvar ') + label.name + ' na wishlist'" @click="save(label)">
                  {{ savedIds.has(label.id) ? '♥' : '♡' }}
                </button>
              </div>
              <div class="beer-copy">
                <p v-if="label.brewery" class="brewer">{{ label.brewery }}</p>
                <h3>{{ label.name }}</h3>
                <label v-if="label.editions" class="edition-picker">
                  Versão ({{ label.editions.length }} opções)
                  <select :value="label.id" @change="selectedEditions[label.cardId] = $event.target.value">
                    <option v-for="edition in label.editions" :key="edition.id" :value="edition.id">
                      {{ editionName(edition, label.editions) }}
                    </option>
                  </select>
                </label>
                <p v-if="label.style || label.abv != null || label.editions" class="facts">
                  {{ [label.style, label.abv != null ? abvFormat.format(label.abv) + '% ABV' : label.editions ? 'Teor a confirmar' : null].filter(Boolean).join(' · ') }}
                </p>
                <UntappdRating v-if="catalogScore(label.rating)" :rating="catalogScore(label.rating)" />
                <ul class="seller-list" aria-label="Lojas com ofertas">
                  <li v-for="shop in label.shops" :key="shop.id">
                    <StoreLogo :src="shop.logoUrl" width="23" height="18" loading="lazy" />{{ shop.name }}
                  </li>
                </ul>
                <div class="card-action">
                  <p><small>{{ label.limited ? 'Preço no plano gratuito' : label.inStock && label.shopCount > 1 ? 'A partir de' : 'Por unidade' }}</small><strong>{{ money.format(label.price) }}</strong></p>
                  <small class="price-time">{{ updated(label.lastCheckedAt) }}</small>
                  <button v-if="waitSeconds" type="button" class="offer-link" disabled>{{ openLabelText(label) }}</button>
                  <RouterLink
v-else class="offer-link" :aria-label="'Ver ofertas de ' + label.name"
                    :to="{ name: 'RetailCatalog', query: { rotulo: label.id } }">{{ openLabelText(label) }} <span aria-hidden="true">↗</span></RouterLink>
                </div>
              </div>
            </article>
          </div>
          <p v-else-if="!loading && !error" class="empty">
            {{ results.collectedAt ? 'Nenhuma cerveja encontrada com esses filtros.' : 'O catálogo está indisponível no momento.' }}
          </p>
          <nav v-if="totalPages > 1" class="pagination" aria-label="Páginas do catálogo">
            <button type="button" class="filter-toggle" :disabled="loading || page === 1" @click="changePage(page - 1)">← Anterior</button>
            <span aria-live="polite">Página {{ page }} de {{ totalPages }}</span>
            <button type="button" class="filter-toggle" :disabled="loading || page === totalPages" @click="changePage(page + 1)">Próxima →</button>
          </nav>
        </section>
      </div>
    </main>
  </div>
</template>

<style scoped>
.rota { --ink:#192820; --forest:#18382d; --moss:#374e43; --paper:#f6f5ee; --line:#dce1d7; color:var(--ink); background:var(--paper); min-height:100vh; font-family:"DM Sans",system-ui,sans-serif; }
.frame { max-width:1200px; width:calc(100% - 64px); margin-inline:auto; }
.hero { background:#102f25; color:#fff9e9; overflow:hidden; }
.hero-inner { position:relative; isolation:isolate; min-height:320px; padding-block:22px 56px; display:grid; align-items:center; grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr); gap:8px; }
.hero-copy { z-index:1; }
.hero-art { position:relative; width:100%; min-width:0; height:clamp(195px,22vw,302px); object-fit:contain; object-position:center right; mask-image:linear-gradient(to right,transparent,#000 18%); }
.hero h1, .detail h1 { font-family:Georgia,serif; font-weight:700; letter-spacing:-.064em; font-size:clamp(2.7rem,6.7vw,5.75rem); line-height:.97; margin:0; }
.hero h1 em { color:#e7c779; font-weight:400; }
.hero h1 { max-width:15ch; font-size:clamp(2.2rem,4.9vw,4.6rem); line-height:1.04; }
.hero p { max-width:37ch; color:#f1eddd; font-size:clamp(1rem,2vw,1.18rem); margin:16px 0 0; }
.search-area { position:relative; margin-top:-38px; }
.search-panel { background:#fffefb; padding:16px; border:1px solid var(--line); box-shadow:0 12px 35px #18352a0e; border-radius:15px; display:grid; grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto; align-items:end; gap:12px; }
.search-panel label { display:grid; gap:5px; font-size:.77rem; font-weight:750; min-width:0; }
.search-actions { display:flex; align-items:stretch; gap:7px; }
.filter-toggle { min-height:40px; padding:6px 11px; background:#edf2e8; color:var(--forest); border:1px solid #c9d8ca; border-radius:8px; font-size:.81rem; font-weight:750; cursor:pointer; white-space:nowrap; }
.filter-toggle[aria-expanded="true"], .filter-toggle[aria-pressed="true"] { background:#e1edde; }
.filter-panel { grid-column:1 / -1; display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px 12px; border-top:1px solid var(--line); margin:4px 0 0; padding:8px 0 1px; min-width:0; }
.filter-panel legend { padding:0 6px 0 0; color:var(--moss); font-size:.82rem; font-weight:750; }
.filter-panel input, .filter-panel select { min-height:40px; }
.filter-panel .deal-filter { align-self:end; min-height:40px; display:flex; align-items:center; }
.filter-panel .deal-filter input { min-height:unset; width:15px; height:15px; margin-right:4px; accent-color:var(--forest); }
.clear-filters { align-self:end; min-height:40px; text-align:left; color:var(--forest); font-size:.8rem; font-weight:750; text-decoration:underline; text-underline-offset:3px; }
.search-panel input, .search-panel select { min-width:0; width:100%; min-height:46px; color:var(--ink); background:#f7f8f2; border:1px solid var(--line); border-radius:8px; padding:0 12px; font:inherit; font-size:.9rem; font-weight:500; }
.solid, .store-button { min-height:46px; padding:0 22px; background:var(--forest); color:#fffef3; border:1px solid var(--forest); border-radius:8px; font-weight:720; cursor:pointer; }
.solid:hover, .store-button:hover { background:#285241; }
.catalog-main { padding:18px 0 64px; }
.quota-line { min-height:38px; color:#49574d; display:flex; align-items:center; justify-content:space-between; gap:12px; font-size:.84rem; margin-bottom:16px; }
.quota-line.blocked { background:#f8ebcc; color:#523914; border:1px solid #e8d5a5; border-radius:9px; padding:12px; }
.quota-line a, .upsell a, .back { color:inherit; font-weight:700; text-underline-offset:3px; }
.alert { color:#7a2c25; background:#fff0ed; padding:12px; border-radius:8px; }
.results-heading, .compare-heading { display:flex; justify-content:space-between; align-items:end; gap:10px; margin:10px 0 18px; }
.results-heading h2, .compare-heading h2 { font-family:Georgia,serif; font-size:clamp(2rem,4vw,3.2rem); line-height:1; letter-spacing:-.05em; margin:0 0 6px; }
.results-heading p, .compare-heading p, .muted, .card-meta { margin:0; color:#526055; font-size:.85rem; }
.result-count { background:#e8eee1; color:#315244; padding:6px 10px; border-radius:20px; font-size:.84rem; white-space:nowrap; }
.applied-filters { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:7px; margin:0 0 12px; }
.applied-filters ul { display:flex; flex-wrap:wrap; gap:6px; margin:0; padding:0; list-style:none; }
.applied-filters li { max-width:100%; overflow-wrap:anywhere; padding:.35rem .7rem; border:1px solid var(--line); border-radius:16px; background:#fffef9; font-size:.82rem; }
.filter-notice { margin-bottom:13px; }
.pagination { display:flex; justify-content:center; align-items:center; flex-wrap:wrap; gap:10px; margin-top:24px; color:var(--forest); font-size:.85rem; }
.beer-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:16px; }
.beer-card { min-width:0; display:flex; flex-direction:column; background:#fffef9; border:1px solid var(--line); border-radius:13px; overflow:hidden; }
.edition-picker { display:grid; gap:5px; font-size:.875rem; font-weight:700; color:#21483b; min-width:0; }
.edition-picker select { width:100%; min-width:0; max-width:100%; font:inherit; padding:9px 5px; text-overflow:ellipsis; border:1px solid #afc5b7; border-radius:8px; background:#f6f8f2; color:#183e31; }
.beer-image { position:relative; display:grid; place-items:center; color:#596354; background:#edeee5; padding:14px; min-height:168px; }
.beer-image :deep(img) { box-sizing:border-box; width:100%; height:152px; object-fit:contain; mix-blend-mode:multiply; }
.results-controls { display:flex; flex-wrap:wrap; align-items:center; justify-content:flex-end; gap:9px; }
.sort-control { display:flex; align-items:center; gap:7px; font-size:.8rem; font-weight:750; color:var(--forest); }
.sort-control select { max-width:min(210px, 55vw); min-height:40px; padding:6px; border:1px solid var(--line); border-radius:7px; background:#fffef9; color:var(--ink); }
.heart-button { position:absolute; top:9px; right:9px; background:#fffef9; color:#244638; width:44px; height:44px; border:1px solid #dce1d7; border-radius:20px; font-size:1.28rem; line-height:1; }
.heart-button[aria-pressed="true"] { background:#f7ecd5; color:#8d3c30; border-color:#e4c4a4; }
.beer-copy { padding:14px; display:grid; gap:7px; grid-template-rows:auto; flex:1; }
.brewer { color:var(--moss); font-size:.79rem; font-weight:750; margin:0; }
.beer-copy h3 { margin:0; color:var(--ink); font-size:1.04rem; line-height:1.22; font-weight:800; overflow-wrap:anywhere; }
.card-action { margin-top:auto; padding-top:9px; border-top:1px solid #ebede5; display:grid; gap:6px; justify-items:start; }
.card-action p { margin:0; display:grid; }
.card-action small { color:#586259; font-size:.71rem; }
.card-action strong { color:var(--forest); font-size:1.19rem; font-variant-numeric:tabular-nums; }
.offer-link { color:var(--forest); padding:7px 8px; background:#edf2e8; border:1px solid #dfe9dc; border-radius:7px; font-size:.78rem; font-weight:750; text-decoration:none; }
.offer-link:hover { background:#dcebd8; }
.facts { color:#3e594a; font-size:.83rem; font-weight:720; margin:0; }
.seller-list { display:flex; flex-wrap:wrap; gap:4px; list-style:none; margin:0; padding:0; }
.seller-list li { color:#365346; background:#f4f6ed; font-size:.7rem; display:flex; align-items:center; gap:3px; padding:2px 6px; border-radius:5px; line-height:1.15; }
.seller-list img, .seller img { object-fit:contain; mix-blend-mode:multiply; }
button:disabled { opacity:.58; cursor:not-allowed; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline:3px solid #bd8c29; outline-offset:3px; }
.empty { padding:30px; background:#fffef7; border-radius:12px; }
.detail-main { padding-top:15px; }
.back { display:inline-block; margin-bottom:15px; color:var(--forest); }
.detail-intro { display:grid; grid-template-columns:minmax(180px,.67fr) minmax(0,1.33fr); gap:clamp(14px,4vw,42px); align-items:center; background:#fffef9; border:1px solid var(--line); border-radius:18px; padding:clamp(14px,3vw,28px); }
.detail-image { border-radius:12px; }
.detail-image :deep(img) { height:clamp(170px,24vw,310px); }
.detail-title { min-width:0; }
.detail h1 { color:var(--forest); font-size:clamp(2rem,5vw,4.35rem); overflow-wrap:anywhere; }
.detail-title .brewer { font-size:1rem; margin-bottom:10px; }
.edition { margin:12px 0 0; color:var(--moss); }
.detail-title .facts { margin-top:13px; }
.details-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-top:15px; }
.compare-heading { margin-top:35px; }
.presentation { padding-block:15px; border-top:1px solid var(--line); }
.presentation h3 { margin:0 0 10px; font-size:.96rem; color:var(--moss); }
.offer-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr)); gap:14px; }
.offer { border:1px solid var(--line); background:#fffef9; border-radius:12px; padding:18px; display:grid; gap:7px; }
.seller { margin:0; color:#26352c; font-weight:800; display:flex; gap:7px; align-items:center; }
.price-time { display:block;color:#465b51;font-size:.79rem;line-height:1.45;margin:6px 0 }
.unit-price { font-size:clamp(1.6rem,4vw,2.4rem); letter-spacing:-.05em; margin:0; line-height:1.12; color:var(--forest); font-weight:850; font-variant-numeric:tabular-nums; }
.unit-price small { color:#566158; font-size:.82rem; letter-spacing:0; font-weight:500; }
.stock { color:#586356; font-size:.81rem; display:flex; gap:7px; align-items:center; margin:0 0 9px; }
.stock::before { content:""; width:7px; height:7px; border-radius:50%; background:currentColor; }
.stock.in_stock { color:#246443; }
.stock.out_of_stock { color:#92503c; }
.store-button { width:100%; display:flex; align-items:center; justify-content:space-between; }
.upsell { color:var(--moss); font-size:.9rem; }
@media (max-width:950px) { .beer-grid { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@media (max-width:700px) {
  .frame { width:calc(100% - 32px); }
  .hero-inner { grid-template-columns:1fr; min-height:0; gap:8px; padding-block:19px 39px; }
  .hero-art { width:100%; height:clamp(94px,30vw,150px); object-position:center; mask-image:none; border-radius:9px; }
  .hero h1 { max-width:19ch; }
  .hero p { margin-top:9px; }
  .search-panel { grid-template-columns:repeat(2,minmax(0,1fr)); padding:12px; }
  .query-field, .search-actions, .search-panel > label { grid-column:1 / -1; }
  .search-actions .solid { flex:1; }
  .filter-panel { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .results-heading { flex-wrap:wrap; align-items:start; }
  .results-controls { flex-basis:100%; justify-content:flex-start; }
  .sort-control { min-width:0; max-width:100%; }
  .sort-control select { min-width:0; }
  .beer-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
  .beer-image { min-height:130px; }
  .beer-image :deep(img) { height:116px; }
  .compare-heading, .quota-line.blocked { flex-wrap:wrap; }
}
@media (max-width:420px) {
  .beer-copy { padding:10px; }
  .detail-intro { grid-template-columns:1fr; }
  .detail-image :deep(img) { height:176px; }
}
</style>
