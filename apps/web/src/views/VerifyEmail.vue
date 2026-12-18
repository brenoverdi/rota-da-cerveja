<template>
  <div class="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-12">
    <div class="w-full max-w-md">
      <div class="text-center mb-8">
        <RouterLink to="/catalogo"><img src="/rota-lupulo.png" alt="Rota da Cerveja" class="w-14 h-14 mx-auto"></RouterLink>
        <h1 class="mt-4 text-3xl font-bold text-gray-900">Confirme seu e-mail</h1>
        <p v-if="verification?.sent" class="mt-2 text-gray-600">
          Enviamos um código de seis dígitos para <strong>{{ email }}</strong>.
        </p>
        <p v-else-if="verification" class="mt-2 text-gray-600">Digite o código de <strong>{{ email }}</strong> ou solicite um novo.</p>
        <p v-else class="mt-2 text-gray-600">Entre com seu e-mail e senha para retomar a confirmação.</p>
      </div>

      <div class="bg-white shadow rounded-xl p-8">
        <form v-if="verification" @submit.prevent="handleVerify" class="space-y-5">
          <div>
            <label for="verification-code" class="block text-sm font-medium text-gray-700 mb-1">Código de verificação</label>
            <input
              v-model="code"
              id="verification-code"
              type="text"
              required
              minlength="6"
              maxlength="6"
              pattern="[0-9]{6}"
              placeholder="123456"
              class="w-full text-center text-3xl tracking-widest px-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
              autocomplete="one-time-code"
              inputmode="numeric"
            />
          </div>

          <p v-if="error" class="text-red-600 text-sm bg-red-50 px-3 py-2 rounded-lg">{{ error }}</p>
          <p v-if="success" role="status" class="text-green-600 text-sm bg-green-50 px-3 py-2 rounded-lg">{{ success }}</p>

          <button
            type="submit"
            :disabled="authStore.loading"
            class="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg transition disabled:opacity-50"
          >
            {{ authStore.loading ? 'Confirmando…' : 'Confirmar e-mail' }}
          </button>
        </form>

        <button v-if="verification" type="button" class="mt-5 text-amber-700 font-medium underline"
          :disabled="resending || authStore.loading" @click="resend">
          {{ resending ? 'Enviando…' : 'Reenviar código' }}
        </button>
        <p class="mt-6 text-center text-sm text-gray-600">
          <router-link :to="{ name: 'Login', query: { redirect: authDestination(route.query.redirect) } }" class="text-amber-700 hover:underline font-medium">Voltar para o login</router-link>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { authDestination } from '@/services/auth-redirect'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const verification = computed(() => authStore.pendingVerification)
const email = computed(() => verification.value?.email)
const code = ref('')
const error = ref('')
const success = ref('')
const resending = ref(false)

const handleVerify = async () => {
  error.value = ''
  success.value = ''
  try {
    await authStore.verifyEmail(code.value)
    router.push(authDestination(route.query.redirect))
  } catch (err) {
    error.value = err.message
  }
}

async function resend() {
  resending.value = true
  error.value = ''
  success.value = ''
  try {
    await authStore.resendEmailCode()
    code.value = ''
    success.value = 'Novo código enviado.'
  } catch (issue) {
    error.value = issue.message
  } finally {
    resending.value = false
  }
}
</script>
