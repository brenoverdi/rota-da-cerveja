<template>
  <div class="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-12">
    <div class="w-full max-w-lg">
      <div class="text-center mb-8">
        <RouterLink to="/conta"><img src="/rota-lupulo.png" alt="Rota da Cerveja" class="w-16 h-16 mx-auto"></RouterLink>
        <h1 class="mt-4 text-3xl font-bold text-gray-900">Crie sua conta</h1>
      </div>

      <div class="bg-white shadow rounded-xl p-8">
        <form @submit.prevent="handleRegister" class="space-y-5">
          <!-- Basic Info -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label for="register-username" class="block text-sm font-medium text-gray-700 mb-1">Nome de usuário</label>
              <input
                v-model="form.username"
                id="register-username"
                autocomplete="username"
                type="text"
                required
                minlength="3"
                maxlength="50"
                class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div>
              <label for="register-email" class="block text-sm font-medium text-gray-700 mb-1">E-mail</label>
              <input
                v-model="form.email"
                id="register-email"
                autocomplete="email"
                type="email"
                required
                class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div>
            <label for="register-password" class="block text-sm font-medium text-gray-700 mb-1">Senha</label>
            <input
              v-model="form.password"
              id="register-password"
              autocomplete="new-password"
              type="password"
              required
              minlength="6"
              placeholder="Pelo menos 6 caracteres"
              class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <!-- Profile Info (Optional) -->
          <div class="border-t border-gray-200 pt-5 mt-5">
            <h3 class="text-sm font-medium text-gray-700 mb-3">Perfil opcional</h3>
            
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Data de nascimento</label>
                <input
                  v-model="form.dateOfBirth"
                  type="date"
                  :max="maxDate"
                  class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Gênero</label>
                <select
                  v-model="form.gender"
                  class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">Selecionar</option>
                  <option value="male">Masculino</option>
                  <option value="female">Feminino</option>
                  <option value="other">Outro</option>
                  <option value="prefer-not-to-say">Prefiro não informar</option>
                </select>
              </div>
            </div>

            <div class="mb-4">
              <label class="block text-sm font-medium text-gray-700 mb-1">País</label>
              <select
                v-model="form.country"
                class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="">Selecionar país</option>
                <option v-for="country in countries" :key="country" :value="country">{{ country }}</option>
              </select>
            </div>

            <div class="mb-4">
              <label class="block text-sm font-medium text-gray-700 mb-1">Estilos favoritos</label>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="style in beerStyles"
                  :key="style"
                  type="button"
                  @click="toggleStyle(style)"
                  :class="[
                    'px-3 py-1.5 text-sm rounded-full border transition-colors',
                    form.favoriteStyles.includes(style)
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-white text-gray-700 border-gray-300 hover:border-amber-400'
                  ]"
                >
                  {{ style }}
                </button>
              </div>
              <p class="text-xs text-gray-500 mt-1">Selecione até 10 estilos</p>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">Sobre você</label>
              <textarea
                v-model="form.bio"
                maxlength="500"
                rows="2"
                class="w-full px-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
              />
              <p class="text-xs text-gray-400 mt-1">{{ form.bio.length }}/500</p>
            </div>
          </div>

          <p v-if="error" class="text-red-600 text-sm bg-red-50 px-3 py-2 rounded-lg">{{ error }}</p>

          <label class="block text-sm"><input v-model="acceptedTerms" type="checkbox" required> Li e concordo com os <a href="/termos-de-uso" target="_blank" rel="noopener" style="text-decoration:underline">Termos de Uso</a> e <a href="/politica-de-privacidade" target="_blank" rel="noopener" style="text-decoration:underline">Política de Privacidade</a></label>
          <button
            type="submit"
            :disabled="authStore.loading"
            class="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg transition disabled:opacity-50"
          >
            {{ authStore.loading ? 'Criando conta…' : 'Criar conta' }}
          </button>
        </form>

        <p class="mt-6 text-center text-sm text-gray-600">
          Já tem conta?
          <router-link :to="{ name: 'Login', query: { redirect: authDestination(route.query.redirect) } }" class="text-amber-600 hover:underline font-medium">Entrar</router-link>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { authDestination } from '@/services/auth-redirect'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const acceptedTerms = ref(false)
const error = ref('')

const beerStyles = [
  'IPA', 'Pale Ale', 'Stout', 'Porter', 'Lager', 'Pilsner', 'Wheat Beer',
  'Sour', 'Belgian', 'Brown Ale', 'Amber Ale', 'Saison', 'Hefeweizen'
]

const countries = [
  'United States', 'United Kingdom', 'Germany', 'Belgium', 'Czech Republic',
  'Netherlands', 'Ireland', 'Canada', 'Australia', 'Brazil', 'Mexico',
  'Japan', 'Denmark', 'Poland', 'Austria', 'France', 'Italy', 'Spain',
  'Portugal', 'Sweden', 'Norway', 'Finland', 'New Zealand', 'South Africa', 'Other'
]

const maxDate = computed(() => {
  const date = new Date()
  date.setFullYear(date.getFullYear() - 18) // Must be 18+
  return date.toISOString().split('T')[0]
})

const form = reactive({
  username: '',
  email: '',
  password: '',
  dateOfBirth: '',
  gender: '',
  country: '',
  bio: '',
  favoriteStyles: []
})

const toggleStyle = (style) => {
  const index = form.favoriteStyles.indexOf(style)
  if (index > -1) {
    form.favoriteStyles.splice(index, 1)
  } else if (form.favoriteStyles.length < 10) {
    form.favoriteStyles.push(style)
  }
}

const handleRegister = async () => {
  error.value = ''
  try {
    const profileData = { acceptedTerms: acceptedTerms.value }
    if (form.dateOfBirth) profileData.dateOfBirth = form.dateOfBirth
    if (form.gender) profileData.gender = form.gender
    if (form.country) profileData.country = form.country
    if (form.bio) profileData.bio = form.bio
    if (form.favoriteStyles.length > 0) profileData.favoriteStyles = form.favoriteStyles

    await authStore.register(form.username, form.email, form.password, profileData)
    router.push({ name: 'VerifyEmail', query: { redirect: authDestination(route.query.redirect) } })
  } catch (err) {
    error.value = err.message
  }
}
</script>
