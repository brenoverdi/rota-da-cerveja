<script setup>
import { computed, watch, nextTick, onMounted, ref } from 'vue'
import api from '@/services/api'

const emit = defineEmits(['ready'])
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const shops = ref([])
const styles = ref([])
const saved = ref([])
const picked = ref([])
const form = ref({ shopId: '', budget: 120, count: 4, priority: 'variety', style: '' })
const bundle = ref(null)
const comparison = ref(null)
const loading = ref(true)
const pending = ref('')
const error = ref('')
const format = cents => money.format(cents / 100)

const result = ref(null)
const source = ref('')
const average = computed(() => Math.round(form.value.budget * 100 / form.value.count))
const saving = computed(() => comparison.value?.oneStore && !comparison.value.unavailable.length
  ? comparison.value.oneStore.cents - comparison.value.split.cents : 0)
const groups = computed(() => {
  const stores = new Map()
  for (const row of comparison.value?.split.rows ?? []) {
    if (!stores.has(row.shopId)) stores.set(row.shopId, { name: row.shop, cents: 0, items: [] })
    const group = stores.get(row.shopId)
    group.cents += row.cents
    group.items.push(row)
  }
  return [...stores.values()]
})
watch(form, () => {
  bundle.value = null
  if (source.value === 'pacote') comparison.value = null
}, { deep: true })
watch(picked, () => {
  if (source.value === 'wishlist') comparison.value = null
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [catalog, preferences] = await Promise.all([api.getRetailCatalog(), api.getRetailPreferences()])
    shops.value = catalog.shops
    styles.value = catalog.facets.styles
    saved.value = preferences.wishlist
    picked.value = saved.value.slice(0, 8).map(item => item.id)
    if (!form.value.shopId) form.value.shopId = shops.value[0]?.id ?? ''
    if (shops.value.length) {
      // The deep-link targets only exist after the store list has been rendered.
      await nextTick()
      emit('ready')
    }
  } catch (issue) {
    error.value = issue.message
  } finally {
    loading.value = false
  }
}

async function build() {
  if (pending.value) return
  pending.value = 'bundle'
  comparison.value = null
  error.value = ''
  bundle.value = null
  try {
    bundle.value = await api.buildRetailBundle({ ...form.value, budget: Math.round(form.value.budget * 100) })
  } catch (issue) {
    error.value = issue.message
  } finally {
    pending.value = ''
  }
}

async function optimize(items, origin = 'wishlist') {
  if (pending.value) return
  pending.value = 'optimize'
  error.value = ''
  comparison.value = null
  source.value = origin
  try {
    comparison.value = await api.optimizeRetailPrices(items)
    await nextTick()
    result.value?.focus({ preventScroll: true })
    result.value?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' })
  }
  catch (issue) { error.value = issue.message }
  finally { pending.value = '' }
}

onMounted(load)
</script>

<template>
  <section id="ferramentas" class="tools" aria-labelledby="tools-title">
    <h2 id="tools-title">Planeje sua compra</h2>
    <p v-if="loading" role="status">Carregando as ferramentas…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <button v-if="error && !shops.length && !loading" type="button" class="secondary" @click="load">Tentar novamente</button>
    <div v-if="shops.length" class="tools-grid">
      <div id="pacote" class="tool">
        <div class="eyebrow">01 · Seleção</div><h3>Monte seu pacote</h3>
        <p>Escolha rótulos individuais de uma loja dentro do seu orçamento.</p>
        <form @submit.prevent="build">
          <label><span id="bundle-shop-label">Loja</span>
            <select :disabled="!!pending" v-model="form.shopId" required aria-labelledby="bundle-shop-label"><option v-for="shop in shops" :key="shop.id" :value="shop.id">{{ shop.name }}</option></select>
          </label>
          <label><span id="bundle-style-label">Estilo</span>
            <select :disabled="!!pending" v-model="form.style" aria-labelledby="bundle-style-label"><option value="">Todos os estilos</option><option v-for="style in styles" :key="style">{{ style }}</option></select>
          </label>
          <label>Orçamento (R$)<input :disabled="!!pending" v-model.number="form.budget" type="number" min="1" max="5000" step="0.01" required></label>
          <label>Quantidade de rótulos<input :disabled="!!pending" v-model.number="form.count" type="number" min="2" max="8" required></label>
          <label><span id="bundle-priority-label">Prioridade</span>
            <select :disabled="!!pending" v-model="form.priority" aria-labelledby="bundle-priority-label"><option value="variety">Variedade</option><option value="price">Menor preço</option><option value="rating">Melhores notas</option></select>
          </label>
          <div class="estimate" v-if="average > 0 && Number.isFinite(average)">Até <b>{{ format(average) }}</b> por rótulo, em média</div>
          <button type="submit" :disabled="!!pending">{{ pending === 'bundle' ? 'Montando…' : 'Montar pacote' }}</button>
        </form>
        <div v-if="bundle" class="output" aria-live="polite">
          <template v-if="bundle.rows.length">
            <div class="receipt">
              <small>{{ bundle.rows[0].shop }} · {{ bundle.rows.length }} de {{ form.count }} rótulos</small>
              <strong>{{ format(bundle.cents) }}</strong>
              <progress :max="Math.round(form.budget * 100)" :value="bundle.cents" aria-label="Orçamento utilizado"></progress>
              <span>Saldo de {{ format(Math.round(form.budget * 100) - bundle.cents) }}</span>
            </div>
            <p v-if="bundle.rows.length < form.count">Seleção parcial. Aumente o orçamento ou amplie os estilos para tentar completar o pacote.</p>
            <p>{{ bundle.mode === 'ai' ? 'Seleção assistida por IA.' : 'Seleção automática pelo catálogo.' }} Subtotal sem frete.</p>
            <ul class="items">
              <li v-for="row in bundle.rows" :key="row.labelId">
                <RouterLink :to="{ name: 'RetailCatalog', query: { rotulo: row.labelId } }">{{ row.brewery ? row.brewery + ' · ' : '' }}{{ row.name }}<small>{{ [row.style, row.volumeMl && row.volumeMl + ' ml', row.rating && '★ ' + row.rating].filter(Boolean).join(' · ') }}</small></RouterLink>
                <span>{{ format(row.cents) }}</span>
              </li>
            </ul>
            <button
type="button" class="secondary" :disabled="!!pending"
              @click="optimize(bundle.rows.map(({ labelId, presentationId }) => ({ labelId, presentationId })), 'pacote')">Comparar preços do pacote</button>
          </template>
          <p v-else>Nenhuma cerveja em estoque atende a esses critérios.</p>
        </div>
      </div>
      <div id="comparar" class="tool">
        <div class="eyebrow">02 · Economia</div><h3>Compare sua compra</h3>
        <p>Compare o menor subtotal entre lojas com uma compra em uma única loja, quando disponível.</p>
        <form v-if="saved.length" class="optimization" @submit.prevent="optimize(picked.map(labelId => ({ labelId })))">
          <fieldset :disabled="!!pending">
            <legend>Wishlist · {{ picked.length }} de 8 selecionados</legend>
            <label v-for="item in saved" :key="item.id">
              <input v-model="picked" type="checkbox" :value="item.id" :disabled="picked.length === 8 && !picked.includes(item.id)"> {{ item.name }}
            </label>
          </fieldset>
          <button type="submit" :disabled="!picked.length || !!pending">{{ pending === 'optimize' ? 'Comparando…' : 'Comparar preços' }}</button>
        </form>
        <p v-else-if="!comparison">Use um pacote desta página ou salve cervejas na <RouterLink to="/catalogo">wishlist do catálogo</RouterLink>.</p>
        <section v-if="comparison" ref="result" tabindex="-1" class="output" aria-label="Resultado da comparação" aria-live="polite">
          <p v-if="comparison.unavailable.length">Sem estoque confirmado: {{ comparison.unavailable.join(', ') }}.</p>
          <template v-if="comparison.split.rows.length">
            <div class="receipt">
              <small>{{ source === 'pacote' ? 'Pacote' : 'Wishlist' }} · {{ comparison.unavailable.length ? 'Comparação parcial' : 'Menor subtotal' }}</small>
              <strong>{{ format(comparison.split.cents) }}</strong>
              <span>{{ groups.length }} {{ groups.length === 1 ? 'loja' : 'lojas' }} · {{ comparison.split.rows.length }} itens</span>
            </div>
            <p v-if="saving > 0" class="estimate">Dividir a compra economiza <b>{{ format(saving) }}</b> antes do frete.</p>
            <p v-else-if="!comparison.oneStore">Nenhuma loja reúne todos os itens disponíveis.</p>
            <p v-else-if="!comparison.unavailable.length">Uma única loja já oferece o menor subtotal.</p>
            <div v-for="group in groups" :key="group.name" class="store">
              <strong>{{ group.name }} · {{ format(group.cents) }}</strong>
              <ul class="items">
                <li v-for="row in group.items" :key="row.labelId">
                  <RouterLink :to="{ name: 'RetailCatalog', query: { rotulo: row.labelId } }">{{ row.name }}
                    <small>{{ row.brewery }}{{ row.volumeMl ? ' · ' + row.volumeMl + ' ml' : '' }}</small>
                  </RouterLink>
                  <span>{{ format(row.cents) }}</span>
                </li>
              </ul>
            </div>
            <details v-if="comparison.oneStore && groups.length > 1">
              <summary>Em uma loja · {{ comparison.oneStore.rows[0].shop }} · {{ format(comparison.oneStore.cents) }}</summary>
              <ul class="items"><li v-for="row in comparison.oneStore.rows" :key="row.labelId">{{ row.name }} <span>{{ format(row.cents) }}</span></li></ul>
            </details>
            <p class="fine">Subtotais sem frete. Confirme o total e o estoque na loja.</p>
          </template>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tools { margin:42px 0 0; color:#1e382b; }
h2,h3 { font-family:Georgia,serif; margin:0 0 12px; }
h2 { font-size:clamp(1.9rem,4vw,2.8rem); letter-spacing:-.04em; }
h3 { font-size:1.55rem; }
p { margin:7px 0 15px; color:#45584a; }
.tools-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; align-items:start; }
.tool { background:#fffdf6; border:1px solid #dfe3d4; border-radius:12px; padding:clamp(14px,3vw,26px); }
form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); align-items:end; gap:10px; }
label { display:grid; gap:4px; font-size:.86rem; font-weight:700; min-width:0; }
select,input:not([type=checkbox]) { min-height:42px; width:100%; min-width:0; padding:6px; border:1px solid #aeb9a8; border-radius:5px; background:#fffdf6; }
button { background:#244936; color:#fffdf6; font-weight:750; border-radius:7px; padding:8px 11px; min-height:42px; border:1px solid #244936; }
button.secondary { background:transparent; color:#244936; }
button:disabled { opacity:.58; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline:3px solid #b17a25; outline-offset:3px; }
.optimization { grid-template-columns:1fr; justify-items:start; }
fieldset { width:100%; display:grid; gap:5px; padding:9px; border:1px solid #c9d2c2; border-radius:5px; max-height:220px; overflow:auto; }
fieldset label { display:flex; align-items:center; gap:7px; }
.output { border-top:1px solid #c9d2c2; margin-top:17px; padding-top:14px; }
.items { list-style:none; margin:9px 0 14px; padding:0; }
.items li { display:flex; justify-content:space-between; gap:8px; padding:6px 0; border-top:1px solid #e6e9dc; }
.items span { white-space:nowrap; }
a { color:#214b35; font-weight:700; text-decoration:underline; text-underline-offset:2px; }
a small { display:block; font-size:.8rem; font-weight:500; color:#45584a; }
.error { color:#862d1e; }
.fine { font-size:.82rem; }
@media(max-width:670px) { .tools-grid { grid-template-columns:1fr; } }
@media(max-width:360px) { form { grid-template-columns:1fr; } }
.tool { min-width:0; border-radius:20px; box-shadow:0 12px 32px #143a2810; overflow-wrap:anywhere; }
.eyebrow { font-size:.75rem; font-weight:800; letter-spacing:.12em; text-transform:uppercase; color:#886022; margin-bottom:10px; }
.estimate,form>button { grid-column:1/-1; width:100%; }
.estimate { background:#edf2e4; padding:12px; border-radius:10px; box-sizing:border-box; }
.receipt { background:#18382d; color:#fff9e8; display:grid; gap:5px; padding:18px; border-radius:14px; }
.receipt strong { font: bold 2rem Georgia,serif; color:#f1ce7b; }
progress { accent-color:#e8c373; width:100%; height:10px; }
.store, details { margin-top:18px; }
summary { cursor:pointer; padding:10px; background:#f6eedb; border-radius:9px; }
fieldset,select,input { box-sizing:border-box; min-width:0; }
.output:focus-visible { outline:2px solid #ac7725; outline-offset:4px; }
@media(max-width:940px) { .tools-grid {grid-template-columns:1fr} }
</style>
