<script setup>
import { nextTick, onMounted, ref } from 'vue'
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

async function optimize(items) {
  if (pending.value) return
  pending.value = 'optimize'
  error.value = ''
  comparison.value = null
  try { comparison.value = await api.optimizeRetailPrices(items) }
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
        <h3>Monte seu pacote</h3>
        <p>Escolha rótulos individuais de uma loja dentro do seu orçamento.</p>
        <form @submit.prevent="build">
          <label><span id="bundle-shop-label">Loja</span>
            <select v-model="form.shopId" required aria-labelledby="bundle-shop-label"><option v-for="shop in shops" :key="shop.id" :value="shop.id">{{ shop.name }}</option></select>
          </label>
          <label><span id="bundle-style-label">Estilo</span>
            <select v-model="form.style" aria-labelledby="bundle-style-label"><option value="">Todos os estilos</option><option v-for="style in styles" :key="style">{{ style }}</option></select>
          </label>
          <label>Orçamento (R$)<input v-model.number="form.budget" type="number" min="1" max="5000" step="0.01" required></label>
          <label>Quantidade de rótulos<input v-model.number="form.count" type="number" min="2" max="8" required></label>
          <label><span id="bundle-priority-label">Prioridade</span>
            <select v-model="form.priority" aria-labelledby="bundle-priority-label"><option value="variety">Variedade</option><option value="price">Menor preço</option><option value="rating">Melhores notas</option></select>
          </label>
          <button type="submit" :disabled="!!pending">{{ pending === 'bundle' ? 'Montando…' : 'Montar pacote' }}</button>
        </form>
        <div v-if="bundle" class="output" aria-live="polite">
          <template v-if="bundle.rows.length">
            <strong>{{ bundle.rows.length }} {{ bundle.rows.length === 1 ? 'rótulo' : 'rótulos' }} · {{ format(bundle.cents) }}</strong>
            <p>{{ bundle.mode === 'ai' ? 'Seleção assistida por IA.' : 'Seleção automática pelo catálogo.' }} Subtotal sem frete.</p>
            <ul class="items">
              <li v-for="row in bundle.rows" :key="row.labelId">
                <RouterLink :to="{ name: 'RetailCatalog', query: { rotulo: row.labelId } }">{{ row.brewery ? row.brewery + ' · ' : '' }}{{ row.name }}</RouterLink>
                <span>{{ format(row.cents) }}</span>
              </li>
            </ul>
            <button
type="button" class="secondary" :disabled="!!pending"
              @click="optimize(bundle.rows.map(({ labelId, presentationId }) => ({ labelId, presentationId })))">Comparar preços do pacote</button>
          </template>
          <p v-else>Nenhuma cerveja em estoque atende a esses critérios.</p>
        </div>
      </div>
      <div id="comparar" class="tool">
        <h3>Otimização de preços</h3>
        <p>Compare o menor subtotal entre lojas com uma compra em uma única loja, quando disponível.</p>
        <form v-if="saved.length" class="optimization" @submit.prevent="optimize(picked.map(labelId => ({ labelId })))">
          <fieldset>
            <legend>Escolha até 8 rótulos da sua wishlist</legend>
            <label v-for="item in saved" :key="item.id">
              <input v-model="picked" type="checkbox" :value="item.id" :disabled="picked.length === 8 && !picked.includes(item.id)"> {{ item.name }}
            </label>
          </fieldset>
          <button type="submit" :disabled="!picked.length || !!pending">{{ pending === 'optimize' ? 'Comparando…' : 'Comparar preços' }}</button>
        </form>
        <p v-else>Use um pacote desta página ou salve cervejas na <RouterLink to="/catalogo">wishlist do catálogo</RouterLink>.</p>
        <section v-if="comparison" class="output" aria-label="Resultado da comparação" aria-live="polite">
          <p v-if="comparison.unavailable.length">Sem estoque confirmado: {{ comparison.unavailable.join(', ') }}.</p>
          <template v-if="comparison.split.rows.length">
            <strong>Menor subtotal · {{ format(comparison.split.cents) }}</strong>
            <p v-if="comparison.oneStore">Uma loja · {{ comparison.oneStore.rows[0].shop }} · {{ format(comparison.oneStore.cents) }}</p>
            <p v-else>As ofertas comparadas estão em mais de uma loja.</p>
            <ul class="items">
              <li v-for="row in comparison.split.rows" :key="row.labelId">
                <RouterLink :to="{ name: 'RetailCatalog', query: { rotulo: row.labelId } }">
                  {{ row.name }}<small>{{ row.shop }}{{ row.volumeMl ? ' · ' + row.volumeMl + ' ml' : '' }}</small>
                </RouterLink>
                <span>{{ format(row.cents) }}</span>
              </li>
            </ul>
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
</style>
