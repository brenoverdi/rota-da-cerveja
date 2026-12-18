<template>
  <div id="app" class="min-h-screen flex flex-col bg-gray-50">
    <!-- Navigation — hidden on auth pages (login/register/verify) -->
    <nav v-if="!route.meta.guest && !route.meta.demo" class="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-30">
      <div class="max-w-6xl mx-auto px-4">
        <div class="flex items-center justify-between h-16">
          <!-- Logo -->
          <router-link to="/" class="flex items-center gap-2 shrink-0">
            <img src="/rota-lupulo.png" alt="" class="w-8 h-8" />
            <span class="text-xl font-bold text-gray-900">Rota da Cerveja</span>
          </router-link>

          <!-- Desktop nav -->
          <div class="hidden md:flex items-center gap-1">
            <router-link to="/" exact-active-class="nav-link-active" class="nav-link">Home</router-link>
            <router-link to="/catalogo" active-class="nav-link-active" class="nav-link">Catálogo</router-link>
            <router-link to="/search" active-class="nav-link-active" class="nav-link">Search</router-link>
            <router-link to="/festivals" active-class="nav-link-active" class="nav-link">Festivals</router-link>
            <router-link to="/breweries" active-class="nav-link-active" class="nav-link">Breweries</router-link>
            <router-link to="/favorites" active-class="nav-link-active" class="nav-link">Favorites</router-link>
            <router-link to="/lists" active-class="nav-link-active" class="nav-link">Lists</router-link>
            <router-link to="/activity" active-class="nav-link-active" class="nav-link">Community</router-link>
          </div>

          <!-- Desktop auth -->
          <div class="hidden md:flex items-center gap-3">
            <template v-if="authStore.isLoggedIn">
              <span class="text-sm text-gray-600">{{ authStore.currentUser?.username }}</span>
              <button @click="handleLogout" class="text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 transition">
                Logout
              </button>
            </template>
            <template v-else>
              <router-link to="/login" class="text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 transition">Sign in</router-link>
              <router-link to="/register" class="text-sm px-3 py-1.5 rounded-lg bg-amber-500 text-white hover:bg-amber-600 transition font-medium">Register</router-link>
            </template>
          </div>

          <!-- Mobile hamburger -->
          <button
            @click="mobileOpen = !mobileOpen"
            class="md:hidden p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition"
            aria-label="Toggle menu"
          >
            <svg v-if="!mobileOpen" class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            <svg v-else class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <!-- Mobile menu -->
      <transition name="slide">
        <div v-if="mobileOpen" class="md:hidden border-t border-gray-100 bg-white">
          <div class="px-4 pt-2 pb-4 space-y-1">
            <router-link @click="mobileOpen = false" to="/" exact-active-class="nav-link-active" class="nav-link block">Home</router-link>
            <router-link @click="mobileOpen = false" to="/catalogo" active-class="nav-link-active" class="nav-link block">Catálogo</router-link>
            <router-link @click="mobileOpen = false" to="/search" active-class="nav-link-active" class="nav-link block">Search</router-link>
            <router-link @click="mobileOpen = false" to="/festivals" active-class="nav-link-active" class="nav-link block">Festivals</router-link>
            <router-link @click="mobileOpen = false" to="/breweries" active-class="nav-link-active" class="nav-link block">Breweries</router-link>
            <router-link @click="mobileOpen = false" to="/favorites" active-class="nav-link-active" class="nav-link block">Favorites</router-link>
            <router-link @click="mobileOpen = false" to="/lists" active-class="nav-link-active" class="nav-link block">Lists</router-link>
            <router-link @click="mobileOpen = false" to="/activity" active-class="nav-link-active" class="nav-link block">Community</router-link>
            <div class="pt-2 border-t border-gray-100">
              <template v-if="authStore.isLoggedIn">
                <p class="text-sm text-gray-500 px-3 py-1.5">{{ authStore.currentUser?.username }}</p>
                <button @click="handleLogout" class="w-full text-left nav-link text-red-500">Logout</button>
              </template>
              <template v-else>
                <router-link @click="mobileOpen = false" to="/login" class="nav-link block">Sign in</router-link>
                <router-link @click="mobileOpen = false" to="/register" class="nav-link block text-amber-600 font-medium">Register</router-link>
              </template>
            </div>
          </div>
        </div>
      </transition>
    </nav>

    <!-- Main Content -->
    <div class="flex-1" :class="{ 'mt-4': !route.meta.demo }">
      <AdBanner v-if="!route.meta.guest && !route.meta.demo" />
      <router-view />
    </div>

    <!-- Footer — hidden on auth pages -->
    <footer v-if="!route.meta.public && !route.meta.demo" class="bg-gray-800 text-white py-8 mt-auto">
      <div class="max-w-6xl mx-auto px-4 text-center">
        <div class="flex items-center justify-center gap-2 mb-2">
          <img src="/rota-lupulo.png" alt="" class="w-6 h-6 rounded bg-white" />
          <span class="text-gray-300 font-semibold">Rota da Cerveja</span>
        </div>
        <p class="text-gray-400">&copy; 2026 Rota da Cerveja</p>
        <p class="text-gray-500 text-sm mt-1">Powered by AI — Drink responsibly</p>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AdBanner from '@/components/AdBanner.vue'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const mobileOpen = ref(false)

const handleLogout = async () => {
  mobileOpen.value = false
  await authStore.logout()
  router.push('/')
}
</script>

<style>
.nav-link {
  @apply text-gray-600 hover:text-gray-900 px-3 py-2 rounded-md text-sm font-medium transition-colors;
}
.nav-link-active {
  @apply text-amber-600 font-semibold;
}
.slide-enter-active,
.slide-leave-active {
  transition: max-height 0.2s ease, opacity 0.2s ease;
  overflow: hidden;
  max-height: 400px;
}
.slide-enter-from,
.slide-leave-to {
  max-height: 0;
  opacity: 0;
}
</style>
