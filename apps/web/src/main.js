import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import App from './App.vue'
import './style.css'

// Import stores for initialization
import { useAuthStore } from './stores/auth'
import { useBeerStore } from './stores/beer'

import i18n from './i18n'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(i18n)
app.use(router)

// Initialize stores after Pinia is installed
const authStore = useAuthStore()
const beerStore = useBeerStore()

// Initialize favorites from localStorage
beerStore.initializeFavorites()

// Initialize authentication state (async session check)
authStore.initializeAuth()

const mount = async () => {
  // The initial route may load asynchronously. Until it resolves, App sees empty
  // route metadata and briefly renders the navigation meant for other pages.
  await router.isReady()
  app.mount('#app')
}
if (document.documentElement.hasAttribute('data-age-check')) window.addEventListener('rota-ready', mount, { once: true })
else mount()
