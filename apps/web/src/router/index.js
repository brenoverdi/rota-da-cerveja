import { nextTick } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import catalogHtml from '../../index.html?raw'
import premiumHtml from '../../premium.html?raw'

// Views

const Search = () => import('../views/Search.vue')
const Login = () => import('../views/Login.vue')
const Register = () => import('../views/Register.vue')
const VerifyEmail = () => import('../views/VerifyEmail.vue')
const Favorites = () => import('../views/Favorites.vue')
const Lists = () => import('../views/Lists.vue')
const ListDetail = () => import('../views/ListDetail.vue')
const Festivals = () => import('../views/Festivals.vue')
const FestivalDetail = () => import('../views/FestivalDetail.vue')
const BreweryMap = () => import('../views/BreweryMap.vue')
const Premium = () => import('../views/Premium.vue')
const Account = () => import('../views/Account.vue')
const Activity = () => import('../views/Activity.vue')
const CatalogDemo = () => import('../views/CatalogDemo.vue')
const Backoffice = () => import('../views/Backoffice.vue')

const routes = [
  { path: '/ir/:label/:offer', component: () => import('../views/VisitStore.vue'), meta: { public: true, demo: true } },
  { path: '/', alias: ['/catalogo', '/demo/catalog', '/index.html'], name: 'RetailCatalog', component: CatalogDemo, meta: { public: true, demo: true } },
  { path: '/search', name: 'Search', component: Search },
  { path: '/login', name: 'Login', component: Login, meta: { guest: true } },
  { path: '/register', name: 'Register', component: Register, meta: { guest: true } },
  { path: '/verify-email', name: 'VerifyEmail', component: VerifyEmail, meta: { guest: true } },
  { path: '/favorites', name: 'Favorites', component: Favorites },
  { path: '/lists', name: 'Lists', component: Lists },
  { path: '/lists/:listId', name: 'ListDetail', component: ListDetail },
  { path: '/festivals', name: 'Festivals', component: Festivals, meta: { public: true } },
  { path: '/festivals/:id', name: 'FestivalDetail', component: FestivalDetail, meta: { public: true } },
  { path: '/breweries', name: 'BreweryMap', component: BreweryMap, meta: { public: true } },
  { path: '/premium', alias: '/premium.html', name: 'Premium', component: Premium, meta: { public: true, demo: true } },
  { path: '/conta', name: 'Account', component: Account, meta: { public: true, demo: true } },
  { path: '/backoffice', name: 'Backoffice', component: Backoffice, meta: { demo: true } },
  { path: '/activity', name: 'Activity', component: Activity },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: to => {
    const target = to.hash ? document.getElementById(to.hash.slice(1)) : null
    return target ? { el: target, top: 12 } : { top: 0 }
  },
})

// Global navigation guard
router.beforeEach((to) => {
  if (to.path === '/favorites') return { name: 'RetailCatalog', query: { painel: 'wishlist' } }
  const auth = useAuthStore()
  
  // Guest-only routes (login, register) — redirect logged-in users to home
  if (to.meta.guest) {
    if (auth.isLoggedIn) return { name: 'RetailCatalog' }
    return
  }
  
  // All other routes require auth UNLESS explicitly marked public
  if (!to.meta.public && !auth.isLoggedIn) {
    return { name: 'Login', query: { redirect: to.fullPath } }
  }
})

// Reuse the initial HTML metadata on SPA transitions. Never copy scripts or user input.
const publicPages = new Map([['RetailCatalog', catalogHtml], ['Premium', premiumHtml]])
router.afterEach(async (to, from, failure) => {
  if (failure) return
  const canonical = document.head.querySelector('link[rel="canonical"]')
  const html = publicPages.get(to.name)
  if (!html) {
    if (canonical) canonical.href = new URL(to.path, location.origin).href
    return
  }
  if (to.name === from.name) return
  // Wait for the previous view to finish restoring its title.
  await nextTick()
  const { head } = new DOMParser().parseFromString(html, 'text/html')
  document.title = head.querySelector('title').textContent
  if (canonical) canonical.href = head.querySelector('link[rel="canonical"]').href
  for (const selector of ['name="description"', 'property="og:title"', 'property="og:description"',
    'property="og:url"', 'property="og:image"', 'property="og:image:alt"']) {
    const tag = 'meta[' + selector + ']'
    document.head.querySelector(tag).content = head.querySelector(tag).content
  }
})

export default router
