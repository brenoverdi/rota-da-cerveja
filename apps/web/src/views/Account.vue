<script setup>
import { computed, ref, watch } from 'vue'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import RotaHeader from '@/components/catalog/RotaHeader.vue'

const auth = useAuthStore()
const plan = ref(null)
const loading = ref(false)
const error = ref('')
const signingOut = ref(false)
const signOutError = ref('')
const expiration = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' })
const planName = computed(() => {
  if (plan.value?.subscribed) return 'Rota Premium'
  if (plan.value?.trial?.active) return 'Rota Premium em teste'
  return 'Conta gratuita'
})
const trialEnd = computed(() => {
  const end = Date.parse(plan.value?.trial?.endsAt)
  return Number.isFinite(end) && plan.value?.trial?.active && !plan.value.subscribed
    ? expiration.format(end) : ''
})
let planRequest = 0

async function loadPlan() {
  const request = ++planRequest
  plan.value = null
  if (!auth.isLoggedIn) {
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    const currentPlan = await api.getPremiumPlan()
    if (request === planRequest) plan.value = currentPlan
  } catch {
    if (request === planRequest) error.value = 'Não foi possível consultar seu plano agora.'
  } finally {
    if (request === planRequest) loading.value = false
  }
}

async function logout() {
  signingOut.value = true
  signOutError.value = ''
  try {
    await auth.logout()
  } catch {
    signOutError.value = 'Não foi possível sair agora. Tente novamente.'
  } finally {
    signingOut.value = false
  }
}

watch(() => auth.currentUser?.id, loadPlan, { immediate: true })
</script>

<template>
  <div class="account-page">
    <RotaHeader />
    <main class="account">
      <section class="account-intro" aria-labelledby="account-title">
        <div>
          <h1 id="account-title">Minha conta</h1>
          <p v-if="auth.isLoggedIn">Consulte seu plano e gerencie sua assinatura.</p>
          <p v-else>Entre para consultar seu plano ou conhecer os benefícios do Premium.</p>
          <div v-if="!auth.isLoggedIn" class="account-actions">
            <RouterLink class="rota-button" :to="{ name: 'Login', query: { redirect: '/conta' } }">Entrar</RouterLink>
            <RouterLink class="rota-button rota-button--primary" :to="{ name: 'Register', query: { redirect: '/conta' } }">Criar conta grátis</RouterLink>
          </div>
        </div>
        <img src="/rota-guias.jpg" alt="" width="900" height="600">
      </section>
      <div v-if="auth.isLoggedIn" class="account-grid">
        <section class="account-card">
          <h2>Perfil</h2>
          <p class="identity">{{ auth.currentUser.username }}</p>
          <p>{{ auth.currentUser.email }}</p>
          <button type="button" class="rota-button" :disabled="signingOut" @click="logout">Sair da conta</button>
          <p v-if="signOutError" role="alert">{{ signOutError }}</p>
        </section>
        <section class="account-card">
          <h2>Seu plano</h2>
          <p v-if="loading" role="status">Consultando seu plano…</p>
          <template v-else-if="error">
            <p role="status">{{ error }}</p>
            <button type="button" class="rota-button" @click="loadPlan">Tentar novamente</button>
          </template>
          <template v-else>
            <p class="identity">{{ planName }}</p>
            <p v-if="trialEnd">Período de teste até {{ trialEnd }}.</p>
            <RouterLink class="rota-button rota-button--primary" to="/premium">{{ plan?.subscribed ? 'Gerenciar assinatura' : 'Ver Rota Premium' }}</RouterLink>
          </template>
        </section>
        <section v-if="plan?.active" class="account-card">
          <h2>Lista de desejos</h2>
          <p>Reveja as cervejas que você salvou para provar depois.</p>
          <RouterLink class="rota-button" :to="{ name: 'RetailCatalog', query: { painel: 'wishlist' } }">Abrir lista</RouterLink>
        </section>
        <section v-if="plan?.active" class="account-card">
          <h2>Alertas das lojas</h2>
          <p>Confira o que chegou nas lojas que você acompanha.</p>
          <RouterLink class="rota-button" :to="{ name: 'RetailCatalog', query: { painel: 'alerts' } }">Ver novidades</RouterLink>
        </section>
      </div>
        </main>
  </div>
</template>

<style scoped>
.account-page { background:#f6f5ee; color:#192820; min-height:100vh; }
.account { width:min(1200px,calc(100% - 32px)); margin:auto; padding:clamp(18px,4vw,36px) 0 64px; }
.account-intro { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr); align-items:center; gap:clamp(18px,5vw,54px); padding:clamp(22px,5vw,52px); margin-bottom:18px; border-radius:17px; color:#fff9eb; background:#18382d; }
.account-intro img { display:block; width:100%; height:auto; max-height:244px; object-fit:cover; aspect-ratio:3/2; border-radius:12px; }
.account-intro p { line-height:1.55; max-width:42ch; margin:12px 0 0; color:#f1eddd; }
h1 { color:#f4d492; font:700 clamp(2.35rem,5vw,4.5rem)/1 Georgia,serif; letter-spacing:-.05em; margin:0; }
h2 { color:#18382d; font:700 1.5rem Georgia,serif; margin:0 0 8px; }
.account-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
.account-card { display:flex; flex-direction:column; align-items:flex-start; padding:clamp(18px,4vw,27px); border:1px solid #dce1d7; border-radius:13px; background:#fffef9; overflow-wrap:anywhere; }
.account-card p { margin:5px 0 13px; }
.account-card .rota-button { margin-top:auto; }
.identity { font-size:1.04rem; font-weight:750; }
.account-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:1.2rem; }
.account-actions .rota-button--primary { color:#18382d; background:#f4d492; border-color:#f4d492; }
@media(max-width:600px) {
  .account-grid, .account-intro { grid-template-columns:1fr; }
  .account-intro { gap:16px; }
  .account-intro img { max-height:142px; object-position:50% 56%; }
}
</style>
