<script setup>
import { nextTick, ref } from 'vue'
import BeerPhoto from './BeerPhoto.vue'
import StoreLogo from './StoreLogo.vue'

const acceptedTerms = ref(false)
const props = defineProps({
  panel: { type: String, default: '' },
  shops: { type: Array, required: true },
  wishlist: { type: Array, required: true },
  following: { type: Object, required: true },
  arrivals: { type: Array, required: true },
  alertIssue: { type: String, default: '' },
  unread: { type: Number, default: 0 },
  canNotify: Boolean,
  notifications: Boolean,
  signedIn: Boolean,
})
const emit = defineEmits(['toggle', 'browse', 'follow', 'save', 'notifications'])
const menuButtons = ref(null)

async function closeMenu() {
  const panel = props.panel
  emit('toggle', panel)
  await nextTick()
  menuButtons.value?.querySelector('[aria-controls="catalog-' + panel + '"]')?.focus()
}
const day = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' })
</script>

<template>
  <div ref="menuButtons" class="menu-buttons">
    <button class="rota-nav-button" type="button" aria-controls="catalog-shops" :aria-expanded="panel === 'shops'" @click="$emit('toggle', 'shops')">Lojas</button>
    <button v-if="signedIn" class="rota-nav-button" type="button" aria-controls="catalog-wishlist" :aria-expanded="panel === 'wishlist'" @click="$emit('toggle', 'wishlist')">
      <span class="heart" aria-hidden="true">♡</span> Wishlist <span v-if="wishlist.length" class="count">{{ wishlist.length }}</span>
    </button>
    <button v-if="signedIn" class="rota-nav-button" type="button" aria-controls="catalog-alerts" :aria-expanded="panel === 'alerts'" @click="$emit('toggle', 'alerts')">
      Alertas <span v-if="unread" class="count">{{ unread }}</span>
    </button>
  </div>

  <div v-if="panel" class="menu-sheet" @keydown.esc.stop="closeMenu">
    <section v-if="panel === 'shops'" id="catalog-shops" aria-labelledby="shop-menu-title">
      <h2 id="shop-menu-title">Lojas</h2>
      <p v-if="alertIssue" role="status">{{ alertIssue }}</p>
      <label v-if="signedIn" style="display:block;margin:16px 0"><input v-model="acceptedTerms" type="checkbox" required> Li e concordo com os <a href="/termos-de-uso" target="_blank" rel="noopener" style="text-decoration:underline">Termos de Uso</a> e <a href="/politica-de-privacidade" target="_blank" rel="noopener" style="text-decoration:underline">Política de Privacidade</a> para seguir novidades das lojas.</label>
      <ul class="shops">
        <li v-for="shop in shops" :key="shop.id">
          <button type="button" class="shop-name" @click="$emit('browse', shop.id)">
            <StoreLogo :src="shop.logoUrl" width="45" height="36" />
            {{ shop.name }}
          </button>
          <button v-if="signedIn" class="secondary" type="button" :disabled="!following[shop.id] && !acceptedTerms" :aria-pressed="Boolean(following[shop.id])" @click="$emit('follow', shop.id, acceptedTerms)">
            {{ following[shop.id] ? 'Seguindo' : 'Seguir novidades' }}
          </button>
        </li>
      </ul>
    </section>

    <section v-else-if="panel === 'wishlist'" id="catalog-wishlist" tabindex="-1" aria-labelledby="wishlist-menu-title">
      <h2 id="wishlist-menu-title">Wishlist</h2>
      <p v-if="alertIssue" role="status">{{ alertIssue }}</p>
      <p v-if="!wishlist.length">Use o coração nos cartões para guardar cervejas.</p>
      <ul v-else>
        <li v-for="item in wishlist" :key="item.id">
          <RouterLink class="linked-item" :to="{ name: 'RetailCatalog', query: { rotulo: item.id } }" @click="$emit('toggle', panel)">
            <BeerPhoto compact :src="item.imageUrl" width="42" height="42" />
            {{ item.name }}
          </RouterLink>
          <button class="secondary" type="button" :aria-label="'Remover ' + item.name + ' da Wishlist'" @click="$emit('save', item)">Remover</button>
        </li>
      </ul>
    </section>

    <section v-else-if="panel === 'alerts'" id="catalog-alerts" tabindex="-1" aria-labelledby="alerts-menu-title">
      <h2 id="alerts-menu-title">Alertas de novidades</h2>
      <div class="alert-options">
        <p>{{ Object.keys(following).length }} {{ Object.keys(following).length === 1 ? 'loja acompanhada' : 'lojas acompanhadas' }}</p>
        <button
v-if="canNotify" type="button" class="secondary" :aria-pressed="notifications"
          @click="$emit('notifications')">{{ notifications ? 'Desativar avisos do navegador' : 'Ativar avisos do navegador' }}</button>
      </div>
      <p v-if="alertIssue" role="status">{{ alertIssue }}</p>
      <p v-if="!Object.keys(following).length">
        <button class="inline" type="button" @click="$emit('toggle', 'shops')">Escolha lojas para acompanhar</button>
      </p>
      <p v-else-if="!arrivals.length">Nenhum novo rótulo nas lojas que você acompanha.</p>
      <ul v-else>
        <li v-for="item in arrivals" :key="item.id">
          <RouterLink v-if="item.labelId" class="linked-item" :to="{ name: 'RetailCatalog', query: { rotulo: item.labelId } }" @click="$emit('toggle', panel)">
            <BeerPhoto compact :src="item.imageUrl" width="42" height="42" />
            <span>{{ item.name }}<small>{{ item.shop }} · {{ day.format(new Date(item.indexedAt)) }}</small></span>
          </RouterLink>
          <span v-else class="linked-item"><span>{{ item.name }}<small>{{ item.shop }} · Indisponível</small></span></span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.secondary { border:1px solid #cbd9ce; border-radius:7px; background:#fffef9; color:#18382d; padding:7px 9px; font-size:.81rem; font-weight:750; white-space:nowrap; }
.secondary[aria-pressed="true"] { background:#e9f1e4; border-color:#a9bcaa; }
.heart { font-size:1.04rem; line-height:1; }
.count { font-size:.72rem; color:#285241; background:#e4eedf; border-radius:1rem; padding:2px 6px; }
.menu-sheet { position:absolute; z-index:12; left:auto; right:0; top:calc(100% - 1px); width:min(440px, 100%); background:#fffef9; border:1px solid #dce1d7; border-radius:0 0 14px 14px; padding:16px; box-shadow:0 18px 36px #17281d23; }
h2 { font:700 1.45rem Georgia,serif; color:#18382d; margin:0 0 8px; }
p { color:#43564a; margin:10px 0 3px; font-size:.86rem; }
ul { padding:0; margin:0; list-style:none; max-height:min(56vh,480px); overflow:auto; }
li { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 0; border-top:1px solid #e8ebe1; }
.shop-name, .linked-item { display:inline-flex; align-items:center; gap:8px; color:#18382d; font-weight:750; text-align:left; font-size:.86rem; text-decoration:none; min-width:0; }
.shop-name img, .linked-item img { flex:none; object-fit:contain; margin:0; background:#f5f6ef; border-radius:5px; }
.linked-item small { color:#526055; display:block; font-size:.76rem; font-weight:500; margin-top:4px; }
.alert-options { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:10px; }
.alert-options p { margin:0; }
.inline { text-decoration:underline; font-weight:700; color:#18382d; }
button:focus-visible, a:focus-visible { outline:3px solid #bd8c29; outline-offset:2px; }
@media(max-width:620px) { .menu-sheet { width:100%; } }
</style>
