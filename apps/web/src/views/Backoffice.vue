<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import api from '@/services/api'
import StoreLogo from '@/components/catalog/StoreLogo.vue'

const factorState = ref(null)
const enrollment = ref(null)
const setupPassword = ref('')
const factorCode = ref('')
let adminProof = ''
const view = ref('coverage')
const dashboard = ref(null)
const offers = ref(null)
const loading = ref(true)
const working = ref(false)
const searching = ref(false)
const error = ref('')
const notice = ref('')
const action = ref(null)
const correction = ref(null)
const users = ref(null)
const accountAction = ref(null)
const userFilters = ref({ q: '', mode: 'all' })
const correctionField = ref(null)
const accountReasonField = ref(null)
const reason = ref('')
const reasonField = ref(null)
const filters = ref({ shopId: '', q: '', mode: 'all' })
const coverageFilter = ref('')
const shopSearch = ref('')
const orderBy = ref('name')
const refreshing = ref(false)
const count = new Intl.NumberFormat('pt-BR')
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const coverageNames = { complete: 'Completa', partial: 'Parcial', blocked: 'Bloqueada', pending: 'Aguardando' }
const shopKey = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
const sortShops = {
  name: (a, b) => a.name.localeCompare(b.name, 'pt-BR'),
  stock: (a, b) => b.stock.pending - a.stock.pending,
  prices: (a, b) => b.prices.pending - a.prices.pending,
  ratings: (a, b) => (b.ratings.total - b.ratings.rated) - (a.ratings.total - a.ratings.rated),
}
const coverageShops = computed(() => (dashboard.value?.shops ?? []).filter(shop =>
  (!coverageFilter.value || (shop.coverage?.status ?? 'pending') === coverageFilter.value) &&
  shopKey(shop.name).includes(shopKey(shopSearch.value))
).sort((a, b) => sortShops[orderBy.value](a, b) || sortShops.name(a, b)))
const offersTitle = ref(null)
const totalPrices = computed(() => dashboard.value?.shops.reduce((total, shop) => total + shop.prices.confirmed, 0) ?? 0)
const kindNames = { shop: 'Loja', offer: 'Oferta', rating: 'Nota' }
const stockNames = { in_stock: 'Em estoque', out_of_stock: 'Esgotada', unknown: 'A confirmar' }
const correctionNames = { name: 'Nome', rating: 'Nota do Untappd', stock: 'Estoque' }
const changeNames = {
  'set-name': 'Nome editado', 'set-rating': 'Nota registrada', 'set-stock': 'Estoque verificado',
  'reset-name': 'Edição de nome removida', 'reset-rating': 'Nota manual removida', 'reset-stock': 'Verificação manual removida',
  suspend: 'Conta suspensa', reactivate: 'Conta reativada',
}
let queryVersion = 0
let usersVersion = 0
let robotsTag
let previousTitle

function atTime(value) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? date.format(timestamp) : 'Ainda não registrada'
}

async function adminRequest(path, options = {}) {
  try {
    return await api.request(path, {
      ...options,
      headers: { ...options.headers, ...(adminProof && { 'X-Backoffice-MFA': adminProof }) },
    })
  } catch (issue) {
    if (issue.status === 428) {
      adminProof = ''
      dashboard.value = null
      offers.value = null
      users.value = null
      correction.value = null
      accountAction.value = null
      action.value = null
      factorState.value = await api.request('/admin/mfa/status')
    }
    throw issue
  }
}

async function setupFactor() {
  working.value = true
  error.value = ''
  try {
    enrollment.value = await api.request('/admin/mfa/enroll', {
      method: 'POST', body: JSON.stringify({ password: setupPassword.value }),
    })
  } catch (issue) {
    error.value = issue.message
  } finally {
    setupPassword.value = ''
    working.value = false
  }
}

async function unlockBackoffice() {
  working.value = true
  error.value = ''
  try {
    const { proof } = await api.request('/admin/mfa/verify', {
      method: 'POST', body: JSON.stringify({ code: factorCode.value }),
    })
    adminProof = proof
    enrollment.value = null
    factorState.value = { enrolled: true, verified: true }
    await loadDashboard()
  } catch (issue) {
    error.value = issue.message
    if (issue.status === 409) {
      enrollment.value = null
      factorState.value = await api.request('/admin/mfa/status').catch(() => null)
    }
  } finally {
    factorCode.value = ''
    working.value = false
  }
}

async function loadDashboard() {
  dashboard.value = await adminRequest('/admin/dashboard')
}

async function exportRatingQueue() {
  working.value = true
  error.value = ''
  try {
    const queue = await adminRequest('/admin/ratings/queue')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(queue, null, 2)], { type: 'application/json' }))
    link.download = 'rota-notas-pendentes.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  } catch (issue) {
    error.value = issue.message
  } finally {
    working.value = false
  }
}

async function refreshDashboard() {
  refreshing.value = true
  error.value = ''
  try {
    await loadDashboard()
    if (view.value === 'offers') await loadOffers(offers.value?.page)
    if (view.value === 'users') await loadUsers(users.value?.page)
  } catch (issue) {
    error.value = issue.message
  } finally {
    refreshing.value = false
  }
}

async function loadOffers(page = 1) {
  const version = ++queryVersion
  searching.value = true
  error.value = ''
  const params = new URLSearchParams({ page: String(page), mode: filters.value.mode, q: filters.value.q })
  if (filters.value.shopId) params.set('shopId', filters.value.shopId)
  try {
    const data = await adminRequest('/admin/offers?' + params)
    if (version === queryVersion) offers.value = data
  } catch (issue) {
    if (version === queryVersion) error.value = issue.message
  } finally {
    if (version === queryVersion) searching.value = false
  }
}

async function loadUsers(page = 1) {
  const version = ++usersVersion
  const params = new URLSearchParams({ ...userFilters.value, page: String(page) })
  searching.value = true
  error.value = ''
  try {
    const data = await adminRequest('/admin/users?' + params)
    if (version === usersVersion) users.value = data
  } catch (issue) {
    if (version === usersVersion) error.value = issue.message
  } finally {
    if (version === usersVersion) searching.value = false
  }
}

async function selectView(tab) {
  error.value = ''
  action.value = null
  correction.value = null
  accountAction.value = null
  queryVersion++
  usersVersion++
  searching.value = false
  view.value = tab
  if (tab === 'offers') await loadOffers()
  if (tab === 'users') await loadUsers()
}

async function chooseCorrection(row, kind) {
  action.value = null
  notice.value = ''
  error.value = ''
  correction.value = {
    row, kind, reset: false, name: row.name, source: row.rating?.source ?? '',
    score: row.rating?.score ?? '', count: row.rating?.count ?? '', exactEdition: false,
    availability: row.stock === 'out_of_stock' ? 'out_of_stock' : 'in_stock',
    price: row.priceConfirmed ? row.price : '', reason: '',
  }
  await nextTick()
  correctionField.value?.focus()
}

async function saveCorrection() {
  const item = correction.value
  const { row, kind, reason } = item
  working.value = true
  error.value = ''
  try {
    let change = { kind, name: item.name.trim() }
    if (!item.reset && kind === 'rating') {
      change = { kind, source: item.source.trim(), score: item.score, count: item.count, exactEdition: item.exactEdition }
    }
    if (!item.reset && kind === 'stock') {
      change = { kind, availability: item.availability }
      if (item.availability === 'in_stock') change.priceCents = Math.round(item.price * 100)
    }
    const result = await adminRequest('/admin/offers/' + row.id + '/correction', {
      method: 'PUT',
      body: JSON.stringify({ fingerprint: row.fingerprint, reason: reason.trim(),
        ...(item.reset ? { action: 'reset', kind } : { action: 'save', change }),
      }),
    })
    correction.value = null
    notice.value = result.changed ? 'Alteração registrada no histórico.' : 'Esse estado já estava aplicado.'
    await Promise.all([loadDashboard(), loadOffers(offers.value?.page)])
  } catch (issue) {
    error.value = issue.message
  } finally {
    working.value = false
  }
}

async function chooseAccount(user) {
  notice.value = ''
  error.value = ''
  accountAction.value = { user, suspended: !user.suspendedAt, reason: '' }
  await nextTick()
  accountReasonField.value?.focus()
}

async function saveAccount() {
  const { user, suspended, reason } = accountAction.value
  working.value = true
  error.value = ''
  try {
    const result = await adminRequest('/admin/users/' + user.id + '/access', {
      method: 'PUT', body: JSON.stringify({ suspended, reason: reason.trim() }),
    })
    accountAction.value = null
    notice.value = result.changed ? (suspended ? 'Conta suspensa e sessões encerradas.' : 'Conta reativada.') : 'Esse estado já estava aplicado.'
    await Promise.all([loadDashboard(), loadUsers(users.value?.page)])
  } catch (issue) {
    error.value = issue.message
  } finally {
    working.value = false
  }
}

async function showShop(id = '', mode = 'all') {
  filters.value = { shopId: id, q: '', mode }
  offers.value = null
  const loadingRows = selectView('offers')
  await nextTick()
  offersTitle.value?.focus()
  await loadingRows
}

async function chooseAction(kind, targetId, hidden, title) {
  notice.value = ''
  error.value = ''
  correction.value = null
  action.value = { kind, targetId, hidden, title }
  reason.value = ''
  await nextTick()
  reasonField.value?.focus()
}

async function saveAction() {
  const { kind, targetId, hidden } = action.value
  working.value = true
  error.value = ''
  try {
    const result = await adminRequest('/admin/visibility', {
      method: 'PUT',
      body: JSON.stringify({ kind, targetId, hidden, reason: reason.value.trim() }),
    })
    action.value = null
    notice.value = result.changed ? (hidden ? 'Item ocultado da vitrine.' : 'Visibilidade restaurada.') : 'Esse estado já estava aplicado.'
    await loadDashboard()
    if (view.value === 'offers') await loadOffers(offers.value?.page)
  } catch (issue) {
    error.value = issue.message
  } finally {
    working.value = false
  }
}

onMounted(async () => {
  previousTitle = document.title
  document.title = 'Backoffice | Rota da Cerveja'
  robotsTag = document.createElement('meta')
  robotsTag.name = 'robots'
  robotsTag.content = 'noindex, nofollow'
  document.head.append(robotsTag)
  try {
    factorState.value = await api.request('/admin/mfa/status')
  } catch (issue) {
    error.value = issue.message
  } finally {
    loading.value = false
  }
})

onUnmounted(() => {
  queryVersion++
  usersVersion++
  robotsTag?.remove()
  document.title = previousTitle
})
</script>

<template>
  <div class="backoffice">
    <header class="masthead">
      <div>
        <RouterLink to="/catalogo" class="brand"><img src="/rota-lupulo.png" alt=""> Rota da Cerveja</RouterLink>
        <h1>Backoffice</h1>
      </div>
      <nav class="mast-actions" aria-label="Navegação do painel">
        <RouterLink to="/catalogo" class="outline">Ver catálogo</RouterLink>
        <RouterLink to="/conta" class="outline">Minha conta</RouterLink>
      </nav>
    </header>

    <main>
      <p v-if="loading" role="status">Carregando o painel…</p>
      <p v-if="error" class="message error" role="alert">{{ error }}</p>
      <p v-if="notice" class="message notice" role="status">{{ notice }}</p>

      <section v-if="factorState && !factorState.verified" class="factor-panel" aria-labelledby="factor-title">
        <h2 id="factor-title">{{ factorState.enrolled ? 'Confirme seu autenticador' : 'Configure o segundo fator' }}</h2>
        <form v-if="!factorState.enrolled && !enrollment" @submit.prevent="setupFactor">
          <p>Confirme sua senha para cadastrar um aplicativo autenticador.</p>
          <label>Senha da conta <input v-model="setupPassword" type="password" maxlength="128" autocomplete="current-password" required></label>
          <button type="submit" class="outline" :disabled="working">Gerar chave de cadastro</button>
        </form>
        <form v-else @submit.prevent="unlockBackoffice">
          <div v-if="enrollment" class="factor-key">
            <p>No autenticador, adicione uma chave manual <strong>baseada em tempo</strong>.</p>
            <p>Conta <strong>{{ enrollment.account }}</strong></p>
            <p>Chave <code>{{ enrollment.seed }}</code></p>
          </div>
          <label>Código de seis dígitos
            <input v-model.trim="factorCode" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required>
          </label>
          <button type="submit" class="outline" :disabled="working">Liberar backoffice</button>
        </form>
      </section>
      <p v-else-if="error && !dashboard && !factorState" class="message"><RouterLink to="/login?redirect=/backoffice">Entrar com a conta administrativa</RouterLink></p>

      <template v-if="dashboard">
        <div class="dashboard-meta">
          <p>Dados do catálogo atualizados em <strong>{{ atTime(dashboard.collectedAt) }}</strong> · horário de Brasília</p>
          <button type="button" class="outline" :disabled="refreshing || working" @click="refreshDashboard">{{ refreshing ? 'Atualizando…' : 'Atualizar painel' }}</button>
        </div>
        <dl class="indicators">
          <div><dt>Lojas com coleta completa</dt><dd>{{ count.format(dashboard.inventory.completeShops) }} <span>de {{ count.format(dashboard.shops.length) }}</span></dd></div>
          <div><dt>Ofertas em estoque</dt><dd>{{ count.format(dashboard.inventory.inStock) }} <span>de {{ count.format(dashboard.inventory.offers) }}</span></dd></div>
          <div><dt>Preços recentes</dt><dd>{{ count.format(totalPrices) }} <span>de {{ count.format(dashboard.inventory.offers) }}</span></dd></div>
          <div><dt>Rótulos com nota confirmada</dt><dd>{{ count.format(dashboard.ratings.rated) }} <span>de {{ count.format(dashboard.ratings.total) }}</span></dd></div>
        </dl>

        <nav class="tabs" aria-label="Áreas do backoffice">
          <button :aria-pressed="view === 'coverage'" :disabled="working" @click="selectView('coverage')">Cobertura</button>
          <button :aria-pressed="view === 'offers'" :disabled="working" @click="selectView('offers')">Ofertas e notas</button>
          <button :aria-pressed="view === 'users'" :disabled="working" @click="selectView('users')">Usuários</button>
          <button :aria-pressed="view === 'controls'" :disabled="working" @click="selectView('controls')">Controles e histórico</button>
        </nav>

        <form v-if="action" class="action-form" @submit.prevent="saveAction">
          <h2>{{ action.hidden ? 'Ocultar' : 'Restaurar' }} {{ action.title }}</h2>
          <label for="moderation-reason">Motivo para o histórico</label>
          <textarea id="moderation-reason" ref="reasonField" v-model="reason" minlength="5" maxlength="350" rows="2" required />
          <div class="toolbar">
            <button type="submit" class="primary" :disabled="working || reason.trim().length < 5">{{ working ? 'Salvando…' : 'Aplicar' }}</button>
            <button type="button" class="outline" :disabled="working" @click="action = null">Cancelar</button>
          </div>
        </form>

        <section v-if="view === 'coverage'" aria-labelledby="coverage-title">
          <div class="section-head">
            <div>
              <h2 id="coverage-title">Cobertura por loja</h2>
              <p>Após 36 horas, o estoque e o preço precisam de nova confirmação. A cobertura inclui ofertas ocultas. Cada rótulo em estoque na vitrine conta uma vez. Após 72 horas, a última nota confirmada continua visível com a data da consulta.</p>
            </div>
              <button type="button" class="outline" :disabled="working" @click="showShop('', 'unrated')">Ver pendências de nota</button>
          </div>
          <div class="section-head">
            <div>
              <h3>Notas pendentes por edição</h3>
              <p>Das notas confirmadas, {{ count.format(dashboard.ratings.stale ?? 0) }} aguardam atualização.</p>
              <p>{{ count.format(dashboard.ratings.refresh) }} com ficha sem média ·
                {{ count.format(dashboard.ratings.pending) }} para conferir ·
                {{ count.format(dashboard.ratings.missingData) }} com dados incompletos</p>
            </div>
            <button type="button" class="outline" :disabled="working" @click="exportRatingQueue">Baixar fila em JSON</button>
          </div>
          <div class="coverage-controls" aria-label="Filtrar lojas">
            <label>Loja <input v-model="shopSearch" type="search" placeholder="Buscar por nome"></label>
            <label>Situação da coleta
              <select v-model="coverageFilter">
                <option value="">Todas</option>
                <option value="complete">Completa</option>
                <option value="partial">Parcial</option>
                <option value="blocked">Bloqueada</option>
                <option value="pending">Aguardando</option>
              </select>
            </label>
            <label>Ordenar por
              <select v-model="orderBy">
                <option value="name">Nome da loja</option>
                <option value="stock">Maior pendência de estoque</option>
                <option value="prices">Maior pendência de preços</option>
                <option value="ratings">Mais rótulos sem nota</option>
              </select>
            </label>
            <p class="coverage-count" role="status">{{ coverageShops.length }} de {{ dashboard.shops.length }} lojas</p>
          </div>
          <p v-if="!coverageShops.length" class="message">Nenhuma loja corresponde aos filtros.</p>
          <div v-else class="store-grid">
            <article v-for="shop in coverageShops" :key="shop.id" class="store-card" :aria-labelledby="'store-' + shop.id">
              <header class="store-head">
                <StoreLogo :src="shop.logoUrl" width="46" height="46" loading="lazy" />
                <div>
                  <h3 :id="'store-' + shop.id"><a :href="shop.listing" target="_blank" rel="noopener noreferrer">{{ shop.name }} <span aria-hidden="true">↗</span></a></h3>
                  <p>Última coleta {{ atTime(shop.checkedAt) }}</p>
                </div>
                <div class="store-badges">
                  <span class="badge" :data-state="shop.coverage?.status ?? 'pending'">{{ coverageNames[shop.coverage?.status] ?? coverageNames.pending }}</span>
                  <span v-if="shop.hidden" class="badge">Oculta na vitrine</span>
                </div>
              </header>

              <dl class="store-metrics">
                <div>
                  <dt>Estoque</dt>
                  <dd>
                    <span class="metric-value">{{ count.format(shop.stock.confirmed) }} <small>de {{ count.format(shop.stock.total) }}</small></span>
                    <progress :value="shop.stock.confirmed" :max="shop.stock.total || 1" :aria-label="'Estoque confirmado em ' + shop.name"></progress>
                    <p>{{ count.format(shop.stock.inStock) }} disponíveis · {{ count.format(shop.stock.soldOut) }} esgotadas</p>
                    <button v-if="shop.stock.pending" type="button" class="metric-link" :disabled="working" @click="showShop(shop.id, 'stock-pending')">{{ count.format(shop.stock.pending) }} a confirmar</button>
                  </dd>
                </div>
                <div>
                  <dt>Preços recentes</dt>
                  <dd>
                    <span class="metric-value">{{ count.format(shop.prices.confirmed) }} <small>de {{ count.format(shop.prices.total) }}</small></span>
                    <progress :value="shop.prices.confirmed" :max="shop.prices.total || 1" :aria-label="'Preços recentes em ' + shop.name"></progress>
                    <p>{{ count.format(shop.prices.decreases) }} quedas · {{ count.format(shop.prices.increases) }} altas nos últimos 7 dias</p>
                    <button v-if="shop.prices.pending" type="button" class="metric-link" :disabled="working" @click="showShop(shop.id, 'price-pending')">{{ count.format(shop.prices.pending) }} a confirmar</button>
                  </dd>
                </div>
                <div>
                  <dt>Notas do Untappd</dt>
                  <dd>
                    <span class="metric-value">{{ count.format(shop.ratings.rated) }} <small>de {{ count.format(shop.ratings.total) }}</small></span>
                    <progress :value="shop.ratings.rated" :max="shop.ratings.total || 1" :aria-label="'Rótulos com nota válida em ' + shop.name"></progress>
                    <p v-if="shop.ratings.total">{{ count.format(shop.ratings.missingData) }} com dados incompletos · {{ count.format(shop.ratings.stale ?? 0) }} notas com mais de 72 h</p>
                    <p v-else>Sem rótulos disponíveis na vitrine.</p>
                    <button v-if="shop.ratings.rated < shop.ratings.total || shop.ratings.stale" type="button" class="metric-link" :disabled="working" @click="showShop(shop.id, 'unrated')">Ver pendências de nota</button>
                  </dd>
                </div>
              </dl>

              <details v-if="shop.coverage || shop.error" class="scan-details">
                <summary>{{ shop.coverage ? count.format(shop.coverage.checked) + ' de ' + count.format(shop.coverage.candidates) + ' fichas conferidas' : 'Detalhes da coleta' }}</summary>
                <p v-if="shop.coverage">{{ count.format(shop.coverage.listingPages) }} páginas ou arquivos consultados<span v-if="shop.coverage.morePages"> · há páginas pendentes</span></p>
                <p v-if="shop.coverage?.detail || shop.error">{{ shop.coverage?.detail || shop.error }}</p>
                <p v-if="shop.coverage?.retryAfter">Nova tentativa após {{ atTime(shop.coverage.retryAfter) }}</p>
                <ul v-if="shop.coverage?.issueSamples?.length">
                  <li v-for="sample in shop.coverage.issueSamples" :key="sample.url">
                    <a :href="sample.url" target="_blank" rel="noopener noreferrer">{{ sample.reason }} ↗</a>
                  </li>
                </ul>
              </details>

              <footer class="store-actions">
                <button type="button" class="outline" :disabled="working" @click="showShop(shop.id)">Ver ofertas</button>
                <button type="button" class="quiet" :disabled="working" @click="chooseAction('shop', shop.id, !shop.hidden, shop.name)">{{ shop.hidden ? 'Restaurar loja' : 'Ocultar loja' }}</button>
              </footer>
            </article>
          </div>
        </section>

        <section v-else-if="view === 'offers'" aria-labelledby="offers-title">
          <h2 id="offers-title" ref="offersTitle" tabindex="-1">Ofertas e notas</h2>
          <form v-if="correction" class="action-form" @submit.prevent="saveCorrection">
            <h3 ref="correctionField" tabindex="-1">{{ correctionNames[correction.kind] }} · {{ correction.row.name }}</h3>
            <p>{{ [correction.row.brewery, correction.row.edition, correction.row.shop].filter(Boolean).join(' · ') }}</p>
            <label v-if="correction.row.correctionKinds.includes(correction.kind)" class="check">
              <input v-model="correction.reset" type="checkbox"> Remover ajuste manual
            </label>
            <div v-if="!correction.reset" class="edit-fields">
              <label v-if="correction.kind === 'name'">Nome do rótulo
                <input v-model.trim="correction.name" required minlength="2" maxlength="160">
              </label>
              <template v-else-if="correction.kind === 'rating'">
                <label>Link da cerveja no Untappd
                  <input v-model.trim="correction.source" type="url" required maxlength="512">
                </label>
                <label>Nota <input v-model.number="correction.score" type="number" step="0.01" min="0.01" max="5" required></label>
                <label>Total de avaliações <input v-model.number="correction.count" type="number" min="1" max="100000000" required></label>
                <label class="check"><input v-model="correction.exactEdition" type="checkbox" required> Conferi a cervejaria, o rótulo e a edição na ficha</label>
              </template>
              <template v-else>
                <a :href="correction.row.url" target="_blank" rel="noopener noreferrer">Abrir oferta na loja ↗</a>
                <label>Estoque observado
                  <select v-model="correction.availability">
                    <option value="in_stock">Em estoque</option>
                    <option value="out_of_stock">Esgotada</option>
                  </select>
                </label>
                <label v-if="correction.availability === 'in_stock'">Preço atual (R$)
                  <input v-model.number="correction.price" type="number" step="0.01" min="0.01" max="100000" required>
                </label>
                <p>A verificação vale por até 36 horas ou até uma coleta mais recente.</p>
              </template>
            </div>
            <label>Motivo para o histórico
              <textarea v-model.trim="correction.reason" minlength="5" maxlength="350" rows="2" required />
            </label>
            <div class="toolbar">
              <button type="submit" class="primary" :disabled="working || correction.reason.length < 5">{{ working ? 'Salvando…' : 'Salvar ajuste' }}</button>
              <button type="button" class="outline" :disabled="working" @click="correction = null">Cancelar</button>
            </div>
          </form>
          <form class="toolbar filters" @submit.prevent="loadOffers()">
            <label>Loja
              <select v-model="filters.shopId">
                <option value="">Todas</option>
                <option v-for="shop in dashboard.shops" :key="shop.id" :value="shop.id">{{ shop.name }}</option>
              </select>
            </label>
            <label>Rótulo ou cervejaria <input v-model.trim="filters.q" type="search" maxlength="100"></label>
            <label>Situação
              <select v-model="filters.mode">
                <option value="all">Todas</option>
                <option value="stock-pending">Estoque a confirmar</option>
                <option value="price-pending">Preço a confirmar</option>
                <option value="unrated">Notas pendentes ou a atualizar</option>
                <option value="hidden">Oferta ou nota oculta</option>
              </select>
            </label>
            <button class="primary" :disabled="searching">{{ searching ? 'Buscando…' : 'Buscar' }}</button>
          </form>
          <p v-if="searching && !offers" role="status">Consultando ofertas…</p>
          <p v-if="offers && !offers.total">Nenhuma oferta para os filtros atuais.</p>
          <template v-if="offers?.total">
            <div class="table-wrap" role="region" aria-label="Tabela de ofertas por loja" tabindex="0" :aria-busy="searching">
              <table>
                <thead><tr><th>Rótulo</th><th>Loja</th><th>Preço</th><th>Estoque</th><th>Untappd</th><th>Visibilidade</th></tr></thead>
                <tbody>
                  <tr v-for="row in offers.rows" :key="row.id">
                    <th scope="row">{{ row.name }}<small>{{ [row.brewery, row.edition, row.volumeMl && row.volumeMl + ' ml'].filter(Boolean).join(' · ') }}</small></th>
                    <td><a :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.shop }}</a></td>
                    <td>
                      {{ money.format(row.price) }}
                      <small>{{ row.priceConfirmed ? 'Observado ' + atTime(row.observedAt) : 'Preço a confirmar' }}</small>
                      <small v-if="row.priceChange">{{ money.format(row.priceChange.beforeCents / 100) }} → {{ money.format(row.priceChange.afterCents / 100) }}</small>
                    </td>
                    <td>{{ stockNames[row.stock] }}<small v-if="row.manualStock">Conferido manualmente em {{ atTime(row.stockObservedAt) }}</small></td>
                    <td>
                      <template v-if="row.rating">
                        <a :href="row.rating.source" target="_blank" rel="noopener noreferrer">{{ row.rating.score?.toLocaleString('pt-BR') ?? 'Ficha' }}</a>
                        <button class="outline" :disabled="working" @click="chooseAction('rating', String(row.rating.beerId), !row.hiddenRating, 'nota de ' + row.name)">{{ row.hiddenRating ? 'Restaurar nota' : 'Ocultar nota' }}</button>
                      </template>
                      <small v-if="row.ratingGap">{{ row.ratingGap }}<template v-if="row.rating?.stale"> · Última consulta em {{ row.rating.checkedOn.slice(0, 10).split('-').reverse().join('/') }}</template></small>
                    </td>
                    <td>
                      <small>{{ row.publicOffer ? 'Na vitrine' : 'Fora da vitrine' }}<span v-if="row.hiddenByShop"> · Loja oculta</span></small>
                      <div class="row-actions">
                        <button class="outline" :disabled="working" @click="chooseCorrection(row, 'name')">Editar nome</button>
                        <button class="outline" :disabled="working" @click="chooseCorrection(row, 'rating')">{{ row.rating?.score ? 'Revisar nota' : 'Registrar nota' }}</button>
                        <button class="outline" :disabled="working" @click="chooseCorrection(row, 'stock')">Verificar estoque</button>
                      <button class="outline" :disabled="working" @click="chooseAction('offer', row.id, !row.hiddenOffer, 'oferta de ' + row.name)">{{ row.hiddenOffer ? 'Restaurar oferta' : 'Ocultar oferta' }}</button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <nav class="toolbar pagination" aria-label="Paginação das ofertas">
              <button class="outline" :disabled="searching || offers.page <= 1" @click="loadOffers(offers.page - 1)">Anterior</button>
              <span>{{ offers.total }} ofertas · Página {{ offers.page }} de {{ Math.ceil(offers.total / offers.pageSize) }}</span>
              <button class="outline" :disabled="searching || offers.page * offers.pageSize >= offers.total" @click="loadOffers(offers.page + 1)">Próxima</button>
            </nav>
          </template>
        </section>

        <section v-else-if="view === 'users'" aria-labelledby="users-title">
          <h2 id="users-title">Usuários</h2>
          <form class="toolbar filters" @submit.prevent="loadUsers()">
            <label>Nome ou e-mail <input v-model.trim="userFilters.q" type="search" maxlength="100"></label>
            <label>Situação
              <select v-model="userFilters.mode">
                <option value="all">Todas</option>
                <option value="active">Ativas</option>
                <option value="suspended">Suspensas</option>
              </select>
            </label>
            <button type="submit" class="primary" :disabled="searching || working">{{ searching ? 'Buscando…' : 'Buscar' }}</button>
          </form>
          <form v-if="accountAction" class="action-form" @submit.prevent="saveAccount">
            <h3>{{ accountAction.suspended ? 'Suspender' : 'Reativar' }} {{ accountAction.user.username }}</h3>
            <p v-if="accountAction.suspended">A suspensão encerra as sessões da Rota. A cobrança é gerenciada no Stripe.</p>
            <label>Motivo para o histórico
              <textarea ref="accountReasonField" v-model.trim="accountAction.reason" minlength="5" maxlength="350" rows="2" required />
            </label>
            <div class="toolbar">
              <button type="submit" class="primary" :disabled="working || accountAction.reason.length < 5">{{ working ? 'Salvando…' : 'Confirmar alteração' }}</button>
              <button type="button" class="outline" :disabled="working" @click="accountAction = null">Cancelar</button>
            </div>
          </form>
          <p v-if="searching && !users" role="status">Consultando contas…</p>
          <p v-if="users && !users.total">Nenhuma conta para os filtros atuais.</p>
          <template v-if="users?.total">
            <div class="table-wrap" role="region" aria-label="Contas da Rota" tabindex="0" :aria-busy="searching">
              <table>
                <thead><tr><th>Conta</th><th>E-mail</th><th>Premium</th><th>Acesso</th></tr></thead>
                <tbody>
                  <tr v-for="user in users.users" :key="user.id">
                    <th scope="row">{{ user.username }}<small>{{ user.email }}</small><small>Cadastro em {{ atTime(user.createdAt) }}</small></th>
                    <td>{{ user.emailVerified ? 'Verificado' : 'Pendente' }}</td>
                    <td>
                      {{ user.billingLinked ? 'Vinculada ao Stripe' : 'Sem vínculo de cobrança' }}
                      <small v-if="user.premiumTrialEndsAt">Término do trial {{ atTime(user.premiumTrialEndsAt) }}</small>
                    </td>
                    <td>
                      <span>{{ user.suspendedAt ? 'Suspensa' : 'Ativa' }}</span>
                      <small v-if="user.administrator">Administração</small>
                      <div v-else class="row-actions">
                        <button type="button" class="outline" :disabled="working" @click="chooseAccount(user)">{{ user.suspendedAt ? 'Reativar' : 'Suspender' }}</button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <nav class="toolbar pagination" aria-label="Paginação das contas">
              <button class="outline" :disabled="searching || users.page <= 1" @click="loadUsers(users.page - 1)">Anterior</button>
              <span>{{ users.total }} contas · Página {{ users.page }} de {{ Math.ceil(users.total / users.pageSize) }}</span>
              <button class="outline" :disabled="searching || users.page * users.pageSize >= users.total" @click="loadUsers(users.page + 1)">Próxima</button>
            </nav>
          </template>
        </section>

        <section v-else aria-labelledby="controls-title">
          <h2 id="controls-title">Controles ativos</h2>
          <p v-if="!dashboard.blocks.length">Nenhum item ocultado.</p>
          <ul v-else class="records">
            <li v-for="block in dashboard.blocks" :key="block.kind + block.targetId">
              <div><strong>{{ kindNames[block.kind] }} {{ block.targetId }}</strong><small>{{ block.reason }} · {{ atTime(block.createdAt) }}</small></div>
              <button class="outline" :disabled="working" @click="chooseAction(block.kind, block.targetId, false, kindNames[block.kind].toLowerCase() + ' ' + block.targetId)">Restaurar</button>
            </li>
          </ul>
          <h2>Histórico administrativo</h2>
          <p v-if="!dashboard.audit.length">Nenhuma alteração registrada.</p>
          <ul v-else class="records">
            <li v-for="event in dashboard.audit" :key="event.id">
              <div><strong>{{ event.hidden ? 'Ocultado' : 'Restaurado' }} · {{ kindNames[event.kind] }} {{ event.targetId }}</strong><small>{{ event.reason }} · Operador {{ event.actorId }} · {{ atTime(event.createdAt) }}</small></div>
            </li>
          </ul>
          <h3>Edições e acessos recentes</h3>
          <p v-if="!dashboard.changes.length">Nenhuma edição registrada.</p>
          <ul v-else class="records">
            <li v-for="event in dashboard.changes" :key="event.id">
              <div><strong>{{ changeNames[event.action] }} · {{ event.area === 'account' ? 'Conta' : 'Oferta' }} {{ event.targetId }}</strong><small>{{ event.reason }} · Operador {{ event.actorId }} · {{ atTime(event.createdAt) }}</small></div>
            </li>
          </ul>
          <h2>Contas e cobrança</h2>
          <p>{{ dashboard.accounts.verified }} de {{ dashboard.accounts.total }} contas verificadas</p>
          <p>{{ dashboard.accounts.trials }} testes Premium ativos · {{ dashboard.accounts.linkedBillingAccounts }} contas vinculadas ao Stripe</p>
          <h3>Entregas recentes do Stripe</h3>
          <ul v-if="dashboard.accounts.stripeEvents?.length">
            <li v-for="event in dashboard.accounts.stripeEvents" :key="event.id">
              {{ atTime(event.receivedAt) }} · {{ event.livemode ? 'Produção' : 'Sandbox' }} · <code>{{ event.type }}</code>
              <span v-if="event.status"> · {{ event.status }}</span>
              <span v-if="event.cancelAtPeriodEnd"> · cancelamento ao fim do período</span>
            </li>
          </ul>
          <p v-else>Nenhuma entrega de cobrança registrada para contas da Rota.</p>
        </section>
      </template>
    </main>
  </div>
</template>


<style scoped>
.factor-panel { max-width:32rem; margin:1.75rem auto; padding:1.5rem; border:1px solid #c8d3c5; border-radius:12px; background:#fffdf6; }
.factor-panel h2 { font-size:1.4rem; margin-bottom:0.75rem; }
.factor-panel form, .factor-panel label { display:grid; gap:0.65rem; }
.factor-panel form { gap:1rem; }
.factor-panel input { width:100%; padding:0.65rem; border:1px solid #789082; border-radius:6px; background:white; }
.factor-panel button { justify-self:start; }
.factor-key code { overflow-wrap:anywhere; }

.backoffice { min-height:100vh; background:#f6f5ee; color:#18382d; }
.masthead { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:1rem; padding:clamp(1.25rem,4vw,2.4rem) max(1.15rem, calc((100% - 78rem) / 2)); background:#17382d; color:#fffdf5; }
.brand { display:inline-flex; align-items:center; gap:.6rem; font-weight:720; text-decoration:none; color:inherit; }
.brand img { width:32px; border-radius:6px; background:#fffdf5; }
h1,h2 { font-family:Georgia,serif; font-weight:700; }
h1 { margin:.55rem 0 0; font-size:clamp(2rem,4vw,3.55rem); line-height:1; color:#f0d08a; }
h2 { font-size:clamp(1.45rem,3vw,2rem); margin:.6rem 0; }
main { max-width:80.3rem; margin:auto; padding:clamp(.85rem,2.2vw,1.15rem) clamp(.85rem,2.2vw,1.15rem) 2.8rem; }
p { margin:0 0 .85rem; color:#40584c; }
.mast-actions,.dashboard-meta,.section-head,.tabs,.toolbar,.actions { display:flex; flex-wrap:wrap; align-items:center; gap:.55rem; }
.dashboard-meta,.section-head { justify-content:space-between; gap:.75rem; }
.dashboard-meta { margin-bottom:.85rem; }
.dashboard-meta p,.section-head p { margin:0; }
.indicators { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:.65rem; margin:0 0 1.2rem; }
.indicators div,.action-form { border:1px solid #d5ded2; background:#fffef9; border-radius:12px; padding:clamp(.7rem,2vw,1.12rem); }
.indicators dt,small { color:#40584c; font-size:.84rem; }
.indicators dd { margin:0; font-size:clamp(1.3rem,3vw,2rem); font-variant-numeric:tabular-nums; font-weight:760; }
.indicators dd span { font-size:.76rem; font-weight:550; color:#40584c; }
.tabs { border-bottom:1px solid #d2dbd0; margin-bottom:1rem; }
.tabs button { min-height:44px; padding:.55rem .65rem; border-bottom:3px solid transparent; text-align:left; }
.tabs button[aria-pressed="true"] { border-color:#245a47; font-weight:760; }
.section-head { margin:1.05rem 0 1rem; }
.section-head p { max-width:67ch; font-size:.88rem; }
.coverage-controls { display:grid; grid-template-columns:minmax(0,1.3fr) repeat(2,minmax(0,1fr)) auto; gap:.65rem; align-items:end; margin-bottom:1rem; }
.coverage-count { margin:0 0 .6rem; font-size:.82rem; white-space:nowrap; }
.store-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.85rem; }
.store-card { display:flex; flex-direction:column; gap:.8rem; padding:clamp(.8rem,2vw,1.2rem); background:#fffef9; border:1px solid #d9e1d3; border-radius:14px; min-width:0; }
.store-head { display:grid; grid-template-columns:46px minmax(0,1fr) auto; gap:.55rem .7rem; align-items:start; }
.store-head h3 { margin:.02rem 0 .14rem; font-size:1.11rem; line-height:1.2; overflow-wrap:anywhere; }
.store-head h3 a { text-decoration:none; }
.store-head h3 a:hover { text-decoration:underline; text-underline-offset:3px; }
.store-head p { margin:0; font-size:.76rem; }
.store-badges { display:grid; justify-items:end; gap:.3rem; }
.badge { display:inline-block; padding:.22rem .5rem; border:1px solid #d5dfd1; border-radius:12px; background:#eef1e8; font-size:.7rem; font-weight:750; }
.badge[data-state="complete"] { color:#215440; background:#dceee0; }
.badge[data-state="partial"] { color:#684714; background:#f6ead1; border-color:#e4d3ae; }
.badge[data-state="blocked"] { color:#782914; background:#f9e5e0; border-color:#e9ccc3; }
.store-metrics { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.45rem; margin:0; }
.store-metrics > div { background:#f3f5ed; border:1px solid #e3e8db; border-radius:9px; padding:.55rem; }
.store-metrics dt { font-size:.78rem; font-weight:730; }
.store-metrics dd { margin:0; }
.metric-value { display:block; margin:.11rem 0 .35rem; font-size:1.09rem; font-weight:760; font-variant-numeric:tabular-nums; }
.store-metrics dd small { font-size:.7rem; font-weight:550; }
.store-metrics progress { --progress-fill:#377256; appearance:none; display:block; width:100%; height:.45rem; border:0; border-radius:999px; overflow:hidden; background:#d9e1d3; }
.store-metrics > div:last-child progress { --progress-fill:#96671d; }
.store-metrics progress::-webkit-progress-bar { background:#d9e1d3; }
.store-metrics progress::-webkit-progress-value { background:var(--progress-fill); border-radius:999px; }
.store-metrics progress::-moz-progress-bar { background:var(--progress-fill); border-radius:999px; }
.store-metrics p { margin:.35rem 0 0; font-size:.72rem; line-height:1.35; }
.metric-link,.quiet { min-height:36px; text-align:left; color:#245240; font-size:.75rem; font-weight:750; text-decoration:underline; text-underline-offset:3px; }
.scan-details { padding-top:.55rem; border-top:1px solid #e0e6d9; font-size:.83rem; }
.scan-details summary { cursor:pointer; padding:.3rem 0; font-weight:750; }
.scan-details p { margin:.45rem 0; }
.scan-details ul { padding-inline-start:1.1rem; }
.store-actions { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:.3rem .6rem; margin-top:auto; }
.table-wrap { overflow:auto; background:#fffef9; border:1px solid #d4ddd0; border-radius:10px; }
table { border-collapse:collapse; width:100%; min-width:690px; text-align:left; font-size:.88rem; }
th,td { padding:.65rem .7rem; border-bottom:1px solid #e3e7dd; vertical-align:top; }
thead { color:#fffef9; background:#245240; }
th[scope="row"] { font-weight:700; }
td a,th a { text-decoration:underline; text-underline-offset:2px; }
.primary,.outline { display:inline-flex; align-items:center; justify-content:center; min-height:40px; padding:.42rem .65rem; border-radius:8px; font-size:.84rem; font-weight:700; text-decoration:none; }
.outline { border:1px solid #aebfb0; background:#fffef9; color:#18382d; }
.primary { border:1px solid #245240; background:#245240; color:white; }
.outline:hover { background:#e9f2e8; }
button:disabled { opacity:.62; cursor:default; }
:focus-visible { outline:3px solid #a96a16; outline-offset:3px; }
td small,th small,.records small { display:block; }
.error { color:#782914; }
.message { padding:.75rem; border-radius:8px; border:1px solid #d4ddd0; background:#fffef9; }
.notice { background:#eaf3e7; }
.action-form { margin-bottom:1rem; }
.action-form h3 { margin:.1rem 0 .4rem; font-size:1.15rem; }
.edit-fields { display:grid; gap:.65rem; max-width:42rem; margin:.6rem 0; }
.edit-fields a { text-decoration:underline; }
.check { display:flex; align-items:center; gap:.45rem; }
.check input { min-height:0; accent-color:#245240; }
.row-actions { display:flex; flex-wrap:wrap; gap:.35rem; margin-top:.4rem; }
label { display:grid; gap:.2rem; min-width:0; font-size:.84rem; font-weight:650; }
textarea,input,select { color:#18382d; border:1px solid #aebfb0; border-radius:8px; background:#fffef9; padding:.5rem; min-height:42px; min-width:0; }
textarea { display:block; width:100%; margin:.35rem 0 .7rem; }
.filters { align-items:flex-end; margin-bottom:1rem; }
.filters input { width:min(280px,100%); }
.pagination { padding:.8rem 0; }
.records { list-style:none; margin:0 0 1.2rem; padding:0; }
.records li { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:1rem; background:#fffef9; border-top:1px solid #d4ddd0; padding:.65rem; }
@media(max-width:900px) { .store-grid { grid-template-columns:1fr; } }
@media(max-width:655px) {
  .coverage-controls,.indicators { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .coverage-controls label:first-child { grid-column:1 / -1; }
  .coverage-count { margin:0; }
}
@media(max-width:390px) {
  .store-head { grid-template-columns:38px minmax(0,1fr); }
  .store-head img { width:38px; height:38px; }
  .store-badges { grid-column:2; justify-items:start; display:flex; flex-wrap:wrap; }
}
</style>
