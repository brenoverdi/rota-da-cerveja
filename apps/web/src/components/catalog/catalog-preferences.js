import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'

const empty = () => ({ wishlist: [], following: {}, seenThrough: '', notifiedThrough: '', notifications: false })

export function useCatalogPreferences(premium) {
  const auth = useAuthStore()
  const accountId = computed(() => premium.value && auth.isLoggedIn ? auth.currentUser.id : null)
  const preferences = ref(empty())
  const panel = ref('')
  const arrivals = ref([])
  const alertIssue = ref('')
  const canNotify = window.isSecureContext && 'Notification' in window
  const unread = computed(() => arrivals.value.filter(item => item.indexedAt > preferences.value.seenThrough).length)
  const storageKey = id => 'rota-catalog-notifications-v2-' + id
  let interval
  let refreshing = false
  let saving = false
  let scope = 0
  let latestRead = 0

  function localSettings(id) {
    try {
      const { notifications, notifiedThrough, seenThrough } = JSON.parse(localStorage.getItem(storageKey(id)) || '{}')
      return { notifications: !!notifications, notifiedThrough: notifiedThrough || '', seenThrough: seenThrough || '' }
    } catch { return {} }
  }

  function writeLocal(changes) {
    if (!accountId.value) return
    const { notifications, notifiedThrough, seenThrough } = preferences.value
    const settings = { notifications, notifiedThrough, seenThrough, ...changes }
    Object.assign(preferences.value, settings)
    try { localStorage.setItem(storageKey(accountId.value), JSON.stringify(settings)) } catch { /* retain current-page state */ }
  }

  async function load() {
    if (!accountId.value || saving) return
    const current = scope
    const request = ++latestRead
    try {
      const data = await api.getRetailPreferences()
      if (scope !== current || request !== latestRead) return
      Object.assign(preferences.value, data)
      await refresh()
    } catch {
      if (scope === current && request === latestRead) alertIssue.value = 'Não foi possível carregar sua wishlist e suas lojas.'
    }
  }

  async function update(kind, id, desired, acceptedTerms) {
    if (!accountId.value || saving) return
    const current = scope
    latestRead++
    saving = true
    try {
      const data = await api.setRetailPreference(kind, id, desired, acceptedTerms)
      if (scope !== current) return
      Object.assign(preferences.value, data)
      arrivals.value = arrivals.value.filter(item => data.following[item.shopId])
      alertIssue.value = ''
      if (kind === 'shop') void refresh()
    } catch {
      if (scope === current) alertIssue.value = 'Não foi possível salvar a alteração. Tente novamente.'
    } finally {
      if (scope === current) saving = false
    }
  }

  function save(label) {
    const ids = new Set([label.id, ...(label.aliasIds ?? [])])
    return update('wishlist', label.id, !preferences.value.wishlist.some(item => ids.has(item.id)))
  }

  function follow(shopId, acceptedTerms) {
    return update('shop', shopId, !preferences.value.following[shopId], acceptedTerms)
  }

  function acknowledge() {
    const latest = arrivals.value[0]?.indexedAt
    if (latest && latest > preferences.value.seenThrough) writeLocal({ seenThrough: latest })
  }

  async function refresh() {
    if (!accountId.value || refreshing || !Object.keys(preferences.value.following).length) return
    const current = scope
    refreshing = true
    try {
      const { entries } = await api.getRetailArrivals()
      if (scope !== current) return
      arrivals.value = entries.filter(item => preferences.value.following[item.shopId])
      alertIssue.value = ''
      if (panel.value === 'alerts') acknowledge()
      if (canNotify && preferences.value.notifications && Notification.permission === 'granted') {
        const fresh = arrivals.value.filter(item => item.indexedAt > preferences.value.notifiedThrough)
        if (fresh.length) {
          new Notification('Novidades na Rota da Cerveja', { body: fresh[0].name + ' · ' + fresh[0].shop, icon: '/rota-lupulo.png', tag: 'rota-novidades' })
          writeLocal({ notifiedThrough: fresh[0].indexedAt })
        }
      }
    } catch {
      if (scope === current && panel.value === 'alerts') alertIssue.value = 'Não foi possível atualizar as novidades agora.'
    } finally {
      if (scope === current) refreshing = false
    }
  }

  function toggle(next) {
    if (next !== 'shops' && !accountId.value) return
    panel.value = panel.value === next ? '' : next
    if (panel.value === 'wishlist') void load()
    if (panel.value === 'alerts') {
      acknowledge()
      void load()
    }
  }

  async function toggleNotifications() {
    if (!accountId.value || !canNotify) return
    if (preferences.value.notifications) {
      writeLocal({ notifications: false })
      return
    }
    const current = scope
    const permission = await Notification.requestPermission()
    if (scope !== current) return
    if (permission !== 'granted') {
      alertIssue.value = 'O navegador não autorizou os avisos. As novidades continuam nesta lista.'
      return
    }
    writeLocal({ notifications: true, notifiedThrough: new Date().toISOString() })
    alertIssue.value = ''
  }

  watch(accountId, id => {
    // Drop in-flight responses from a previous login before showing the new account.
    scope++
    saving = false
    refreshing = false
    preferences.value = id ? { ...empty(), ...localSettings(id) } : empty()
    panel.value = ''
    arrivals.value = []
    alertIssue.value = ''
    if (id) void load()
  }, { immediate: true })

  onMounted(() => {
    window.addEventListener('focus', load)
    interval = window.setInterval(refresh, 90_000)
  })
  onUnmounted(() => {
    scope++
    window.removeEventListener('focus', load)
    window.clearInterval(interval)
  })

  return { preferences, panel, arrivals, unread, alertIssue, canNotify, save, follow, toggle, toggleNotifications }
}
