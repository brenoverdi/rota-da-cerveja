<script setup>
import { computed, ref } from 'vue'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  src: { type: String, default: '' },
  compact: { type: Boolean, default: false },
})
const failed = ref('')
// A imagem substituta só aparece na interface. A ausência da foto original é preservada no catálogo.
const photo = computed(() => props.src?.trim() && props.src !== failed.value ? props.src : '')
</script>

<template>
  <img
    v-if="photo"
    :key="photo" v-bind="$attrs"
    :src="photo"
    alt=""
    referrerpolicy="no-referrer"
    decoding="async"
    @error="failed = photo">
  <img v-else-if="compact" v-bind="$attrs" src="/rota-copo.webp" alt="Sem imagem disponível" decoding="async">
  <div v-else class="beer-photo-placeholder">
    <img src="/rota-copo.webp" alt="" decoding="async" v-bind="$attrs">
    <span>Sem imagem disponível</span>
  </div>
</template>

<style scoped>
.beer-photo-placeholder {
  position: relative;
  width: 100%;
  text-align: center;
}

.beer-photo-placeholder img {
  display: block;
  padding-bottom: 28px;
}

.beer-photo-placeholder span {
  position: absolute;
  inset-inline: 0;
  bottom: 1px;
  color: #435347;
  font-size: .75rem;
  font-weight: 600;
  line-height: 1.15;
}
</style>
