<template>
  <div class="min-h-screen flex items-center justify-center bg-gray-50 px-4 py-12">
    <div class="w-full max-w-md">
      <div class="text-center mb-8">
        <RouterLink to="/conta"><img src="/rota-lupulo.png" alt="Rota da Cerveja" class="w-16 h-16 mx-auto"></RouterLink>
        <h1 class="mt-4 text-3xl font-bold text-gray-900">Entre na sua conta</h1>
      </div>

      <div class="bg-white shadow rounded-xl p-8 space-y-5">
        <div v-if="authStore.error" class="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">
          {{ authStore.error }}
        </div>

        <form @submit.prevent="handleLogin" class="space-y-4">
          <div>
            <label for="login-email" class="block text-sm font-medium text-gray-700 mb-1">E-mail</label>
            <input
              id="login-email"
              v-model="email"
              type="email"
              required
              autocomplete="username"
              :disabled="authStore.loading"
              class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-gray-50"
            />
          </div>
          <div>
            <label for="login-password" class="block text-sm font-medium text-gray-700 mb-1">Senha</label>
            <input
              id="login-password"
              v-model="password"
              type="password"
              required
              autocomplete="current-password"
              :disabled="authStore.loading"
              class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-gray-50"
            />
          </div>

          <button
            type="submit"
            :disabled="authStore.loading || !email || !password"
            class="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg transition disabled:opacity-50"
          >
            {{ authStore.loading ? 'Entrando…' : 'Entrar' }}
          </button>
        </form>

        <p class="text-center text-sm text-gray-600">
          Ainda não tem conta?
          <router-link :to="{ name: 'Register', query: { redirect: authDestination(route.query.redirect) } }" class="text-amber-600 hover:underline font-medium">Criar conta</router-link>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { authDestination } from '@/services/auth-redirect'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const email = ref('')
const password = ref('')

const handleLogin = async () => {
  try {
    const result = await authStore.login(email.value, password.value)
    const redirect = authDestination(route.query.redirect)
    router.push(result.verification ? { name: 'VerifyEmail', query: { redirect } } : redirect)
  } catch {
    // Error handled by store
  }
}
</script>
