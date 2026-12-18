<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import PremiumTools from '@/components/catalog/PremiumTools.vue'
import RotaHeader from '@/components/catalog/RotaHeader.vue'

const auth = useAuthStore()
const route = useRoute()
const plan = ref(null)
const loading = ref(true)
const busy = ref(false)
const startingTrial = ref(false)
const error = ref('')
const waitingForSubscription = ref(false)
let retryTimer
let mounted = true
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })
const trialEnd = computed(() => plan.value?.trial?.endsAt ? date.format(new Date(plan.value.trial.endsAt)) : '')
const launchPriceCents = 799
// The advertised launch price can be shown before launch. The Stripe amount always takes precedence at checkout.
const price = computed(() => money.format((plan.value?.offer?.amount ?? launchPriceCents) / 100))

const benefits = [
  { title: 'Otimização de preços', description: 'Compare o subtotal do mesmo pacote em uma loja ou dividindo a compra entre lojas.', icon: 'prices', anchor: 'otimizador' },
  { title: 'Monte seu pacote com IA', description: 'Defina loja, orçamento e quantidade. Receba uma seleção de rótulos disponíveis.', icon: 'pack', anchor: 'montador' },
  { title: 'Escolha pela nota', description: 'Filtre pelo Untappd e ordene pela nota ou pela relação entre nota e preço.', icon: 'ratings', anchor: 'notas' },
]

async function refreshPlan(attempt = 0) {
  try {
    const data = await api.getPremiumPlan()
    if (!mounted) return
    plan.value = data
    error.value = ''
    waitingForSubscription.value = auth.isLoggedIn && route.query.payment === 'returned' && !data.subscribed
    if (waitingForSubscription.value && data.offer && attempt < 4) {
      retryTimer = window.setTimeout(() => refreshPlan(attempt + 1), 2500)
    }
  } catch {
    if (mounted) error.value = 'Não foi possível consultar a assinatura. Tente novamente.'
  } finally {
    if (mounted) loading.value = false
  }
}

async function goToBilling(portal) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const { url } = portal ? await api.openPremiumPortal() : await api.upgradePremium()
    window.location.assign(url)
  } catch (issue) {
    error.value = issue.message
  } finally {
    busy.value = false
  }
}

async function beginTrial() {
  if (startingTrial.value) return
  startingTrial.value = true
  error.value = ''
  try { plan.value = await api.startPremiumTrial() }
  catch (issue) { error.value = issue.message }
  finally { startingTrial.value = false }
}

function scrollToBenefit(hash) {
  const fallbacks = { '#pacote': 'montador', '#comparar': 'otimizador' }
  if (!['#pacote', '#comparar', '#montador', '#otimizador', '#notas', '#beneficios', '#ferramentas'].includes(hash)) return
  const target = document.getElementById(hash.slice(1)) ||
    (plan.value?.active && ['#pacote', '#comparar'].includes(hash) ? document.getElementById('ferramentas') : null) ||
    (fallbacks[hash] ? document.getElementById(fallbacks[hash]) : null)
  target?.scrollIntoView()
}

watch(() => route.hash, async hash => {
  await nextTick()
  if (!loading.value) scrollToBenefit(hash)
})

onMounted(async () => {
  await refreshPlan()
  await nextTick()
  scrollToBenefit(route.hash)
})
onUnmounted(() => {
  mounted = false
  window.clearTimeout(retryTimer)
})
</script>

<template>
  <div class="premium-page">
    <RotaHeader />
    <main class="frame content">
      <section class="hero" aria-labelledby="premium-title">
        <div class="headline">
          <h1 id="premium-title">Rota Premium</h1>
          <p>Monte um pacote dentro do orçamento e descubra em quais lojas os mesmos rótulos saem por menos.</p>
          <a class="rota-button detail-link" href="#beneficios">Ver benefícios <span aria-hidden="true">↓</span></a>
        </div>
        <section class="subscription" aria-labelledby="subscription-title">
          <h2 id="subscription-title">{{ !loading && !plan?.offer ? 'Preço de lançamento' : 'Assinatura mensal' }}</h2>
          <p class="price">{{ price }} <small>/ mês</small></p>
          <p v-if="plan?.offer?.testMode">Checkout de teste do Stripe</p>
          <p v-if="waitingForSubscription" role="status">Aguardando a confirmação da assinatura.</p>
          <p v-if="loading" role="status">Consultando disponibilidade…</p>
          <template v-else-if="plan?.active">
            <p class="active" role="status">{{ plan.trial?.active && !plan.subscribed ? 'Teste ativo até ' + trialEnd : 'Assinatura ativa' }}</p>
            <a class="cta" href="#ferramentas">Abrir ferramentas</a>
            <template v-if="plan.trial?.active && !plan.subscribed && plan.offer && !waitingForSubscription">
              <button type="button" class="quiet" :disabled="busy" @click="goToBilling(false)">Assinar agora</button>
              <p>A assinatura paga começa após a confirmação no checkout.</p>
            </template>
            <button v-if="plan.canManage" type="button" class="quiet" :disabled="busy" @click="goToBilling(true)">Gerenciar assinatura</button>
          </template>
          <template v-else-if="!auth.isLoggedIn || plan?.trial?.eligible">
            <p>Experimente por sete dias, sem cartão. Ao final, você volta para a conta gratuita.</p>
            <button v-if="auth.isLoggedIn" type="button" class="cta" :disabled="startingTrial" @click="beginTrial">
              {{ startingTrial ? 'Ativando…' : 'Iniciar 7 dias grátis' }}
            </button>
            <RouterLink v-else class="cta" :to="{ name: 'Register', query: { redirect: '/premium' } }">Criar conta para testar</RouterLink>
            <button v-if="auth.isLoggedIn && plan.offer" type="button" class="quiet" :disabled="busy" @click="goToBilling(false)">Assinar agora</button>
            <RouterLink v-if="!auth.isLoggedIn" class="quiet" :to="{ name: 'Login', query: { redirect: '/premium' } }">Já tenho conta</RouterLink>
          </template>
          <template v-else-if="plan?.offer">
            <button v-if="auth.isLoggedIn" type="button" class="cta" :disabled="busy" @click="goToBilling(false)">
              {{ busy ? 'Abrindo checkout…' : 'Assinar Rota Premium' }}
            </button>
            <RouterLink v-else class="cta" :to="{ name: 'Login', query: { redirect: '/premium' } }">Entrar para assinar</RouterLink>
            <button v-if="plan.canManage" type="button" class="quiet" :disabled="busy" @click="goToBilling(true)">Gerenciar cobrança</button>
          </template>
          <p v-else-if="!error" role="status">{{ plan?.trial?.used ? 'Seu teste terminou. Assinaturas ainda indisponíveis.' : 'Assinaturas ainda indisponíveis.' }}</p>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
        </section>
      </section>

      <section id="beneficios" class="advantages" aria-labelledby="benefits-title" tabindex="-1">
        <div class="section-heading">
          <h2 id="benefits-title">Benefícios do Premium</h2>
          <p>Encontre rótulos pelo perfil que você gosta e compare os preços da sua seleção.</p>
        </div>
        <div class="feature-list">
          <article v-for="benefit in benefits" :id="benefit.anchor" :key="benefit.icon" class="feature">
            <img
v-if="benefit.icon === 'pack' || benefit.icon === 'prices'"
              :src="benefit.icon === 'pack' ? '/rota-guias.jpg' : '/rota-comparar.jpg'"
              width="360" height="200" alt="" loading="lazy">
            <div class="feature-copy">
              <span v-if="benefit.icon !== 'pack' && benefit.icon !== 'prices'" class="feature-icon" :class="benefit.icon" aria-hidden="true"></span>
              <h3>{{ benefit.title }}</h3>
              <p>{{ benefit.description }}</p>
              <RouterLink v-if="benefit.icon === 'ratings' && plan?.active" class="quiet" :to="{ name: 'RetailCatalog', hash: '#catalogo' }">Ver catálogo</RouterLink>
              <a v-else-if="plan?.active" class="quiet" :href="benefit.icon === 'pack' ? '#pacote' : '#comparar'">Abrir ferramenta</a>
            </div>
          </article>
        </div>
      </section>

      <PremiumTools v-if="auth.isLoggedIn && plan?.active" @ready="scrollToBenefit(route.hash)" />

      <section class="comparison" aria-labelledby="comparison-title">
        <h2 id="comparison-title">Compare os planos</h2>
        <table>
          <thead><tr><th scope="col">Recurso</th><th scope="col">Conta gratuita</th><th scope="col">Premium</th></tr></thead>
          <tbody>
            <tr><th scope="row">Wishlist e alertas de lojas</th><td>Inclusos</td><td>Inclusos</td></tr>
            <tr><th scope="row">Ofertas por embalagem</th><td>Até duas</td><td>Todas</td></tr>
            <tr><th scope="row">Busca, fichas e links de compra</th><td>50 ações por rede</td><td>Sem limite</td></tr>
            <tr><th scope="row">Filtros e ordenações por nota</th><td>—</td><td>Inclusos</td></tr>
            <tr><th scope="row">Pacotes e otimização de preços</th><td>—</td><td>Inclusos</td></tr>
          </tbody>
        </table>
      </section>
    </main>
  </div>
</template>

<style scoped>
.premium-page { --ink:#1d3128; --forest:#214535; --paper:#f5f3e8; --olive:#ccd7bd; color:var(--ink); background:var(--paper); min-height:100vh; padding-bottom:64px; }
.frame { width:min(1200px,calc(100% - 32px)); margin-inline:auto; }
.content { padding-top:clamp(18px,4vw,36px); }
:global(html:has(.premium-page)) { scroll-behavior:smooth; }
.quiet:hover { text-decoration:underline; text-underline-offset:3px; }
.hero { position:relative; display:grid; grid-template-columns:minmax(0,1.35fr) minmax(238px,.65fr); align-items:center; gap:clamp(18px,4vw,48px); padding:clamp(20px,4.6vw,56px); border-radius:17px; color:#fffbee; background:radial-gradient(ellipse at 87% 24%,#4b6a4b,#183a2d 58%,#11291f); }
.headline h1 { font:700 clamp(2.6rem,6.6vw,5.8rem)/1 Georgia,serif; letter-spacing:-.06em; margin:0 0 13px; color:#f4d492; overflow-wrap:normal; }
.headline p { font-size:clamp(1.02rem,2vw,1.28rem); max-width:42ch; margin:0 0 16px; }
.detail-link { gap:.45rem; color:#fff9eb; background:#ffffff0b; border-color:#f4d49299; }
.detail-link:hover { background:#ffffff20; }
.subscription { padding:clamp(17px,3vw,30px); background:#fffdf3; color:var(--ink); border:1px solid #e8dfc7; border-radius:12px; box-shadow:0 15px 32px #12281b55; }
.subscription h2 { font-size:.9rem; font-weight:800; margin:0 0 9px; }
.subscription p:not(.price) { font-size:.89rem; margin:8px 0 13px; }
.price { margin:0 0 14px; padding:0 0 13px; border-bottom:1px solid #dcdecf; color:var(--forest); font:700 clamp(2.4rem,4.6vw,4.05rem)/1 Georgia,serif; letter-spacing:-.075em; }
.price small { font:600 .92rem/1.2 system-ui,sans-serif; letter-spacing:0; white-space:nowrap; }
.cta { display:flex; justify-content:center; align-items:center; width:100%; min-height:44px; border-radius:8px; color:#fffdf3; background:var(--forest); padding:8px 14px; text-decoration:none; text-align:center; font:700 .9rem/1.2 system-ui,sans-serif; }
.cta:hover { background:#315b44; }
.quiet { display:inline-block; padding:4px 0; margin-top:7px; color:var(--forest); text-decoration:underline; text-underline-offset:3px; font-weight:700; font-size:.89rem; }
.active { color:#276546; font-weight:800; }
.error { color:#8d2b1d; }
.advantages,.comparison { margin-top:clamp(27px,5vw,52px); scroll-margin-top:1.25rem; }
.advantages h2,.comparison h2 { font:700 clamp(1.9rem,4vw,2.85rem)/1.07 Georgia,serif; letter-spacing:-.048em; margin:0; color:var(--forest); }
.section-heading { margin-bottom:17px; }
.section-heading p { max-width:52ch; margin:8px 0 0; color:#435548; }
.feature-list { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; }
.feature { min-width:0; border:1px solid #dfe3d3; border-radius:12px; overflow:hidden; background:#fffdf5; }
.feature img { width:100%; height:auto; aspect-ratio:16/8; object-fit:cover; background:#e9dfc5; }
.feature-copy { padding:clamp(14px,2.8vw,26px); }
.feature h3 { font:700 1.35rem/1.1 Georgia,serif; margin:10px 0 7px; }
.feature p { font-size:.93rem; color:#435548; margin:0; }
.feature-icon { display:block; height:23px; width:23px; border:2px solid #315943; border-radius:7px; position:relative; }
.feature-icon.prices::before,.feature-icon.prices::after { content:""; position:absolute; height:2px; left:4px; right:4px; background:#315943; top:6px; }
.feature-icon.prices::after { top:11px; right:8px; }
.feature-icon.pack { border-radius:3px 3px 7px 7px; }
.feature-icon.pack::before { content:""; position:absolute; inset:-3px 7px 9px; border-inline:1px solid #315943; }
.feature-icon.ratings { border-radius:50%; }
.feature-icon.ratings::before { content:""; position:absolute; inset:5px; background:#315943; border-radius:50%; }
table { width:100%; margin-top:14px; table-layout:fixed; border-collapse:collapse; text-align:left; background:#fffdf5; font-size:.94rem; }
thead { background:#e1e9d8; color:var(--forest); }
th,td { border-bottom:1px solid #dedfd1; padding:10px clamp(6px,2vw,18px); overflow-wrap:anywhere; }
th:first-child { width:53%; }
tbody th { font-weight:650; }
a:focus-visible,button:focus-visible { outline:3px solid #bc872d; outline-offset:3px; }
@media(max-width:700px) {
  .hero { grid-template-columns:1fr; min-height:0; }
  .headline h1 { margin-top:8px; }
  .headline p { margin-bottom:13px; }
  .feature-list { grid-template-columns:1fr; gap:8px; }
}
@media(prefers-reduced-motion:reduce) {
  :global(html:has(.premium-page)) { scroll-behavior:auto; }
}
@media(max-width:430px) {
  .headline h1 { font-size:clamp(2.35rem,10vw,3.8rem); margin-top:0; }
  .subscription { padding:15px; }
  .price { font-size:clamp(2rem,9vw,2.7rem); }
  th:first-child { width:46%; }
  table { font-size:.8rem; }
}
</style>
