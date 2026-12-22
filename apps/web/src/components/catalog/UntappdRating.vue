<script setup>
defineProps({ rating: { type: Object, required: true }, full: Boolean })
const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' })
const checked = rating => date.format(new Date(rating.checkedOn))
</script>

<template>
  <a
    v-if="!rating.needsReview && rating.statusUntappd !== 'revisao'"
    class="untappd"
    :class="{ full }"
    :href="rating.source"
    target="_blank"
    rel="noopener noreferrer"
    :aria-label="'Ver ' + decimal.format(rating.score) + ' de 5 na ficha oficial do Untappd' + (rating.stale ? ', última consulta em ' + checked(rating) : '')"
  >
    <img
      src="https://untappd.com/assets/favicon-32x32-v2.png"
      width="17"
      height="17"
      alt=""
      referrerpolicy="no-referrer"
    >
    <strong>{{ decimal.format(rating.score) }}<template v-if="full"> / 5</template></strong>
    <small v-if="rating.stale">Consulta de {{ checked(rating) }}</small>
    <span v-if="full">Fonte: Untappd · {{ rating.count.toLocaleString('pt-BR') }} avaliações ↗</span>
    <span v-else aria-hidden="true">↗</span>
  </a>
</template>

<style scoped>
.untappd { display:inline-flex; align-items:center; gap:5px; width:max-content; max-width:100%; min-height:28px; border-radius:6px; padding:3px 7px; color:#614510; background:#fff0c8; font-size:.78rem; text-decoration:none; white-space:nowrap; }
.untappd img { width:17px; height:17px; border-radius:3px; flex:none; }
.untappd.full { padding:8px 11px; gap:7px; flex-wrap:wrap; white-space:normal; font-size:.83rem; }
.untappd strong { font-variant-numeric:tabular-nums; }
.untappd:has(small) { flex-wrap:wrap; white-space:normal; }
.untappd small { font-size:.75rem; }
.untappd:hover { background:#f7e4a6; }
.untappd:focus-visible { outline:3px solid #bd8c29; outline-offset:3px; }
</style>
