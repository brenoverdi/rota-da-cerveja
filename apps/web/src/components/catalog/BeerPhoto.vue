<script setup>
import { computed, ref } from 'vue'

const props = defineProps({ src: { type: String, default: '' } })
const failed = ref('')
// A ilustração é só de apresentação. O catálogo continua registrando a ausência da foto original.
const photo = computed(() => props.src?.trim() && props.src !== failed.value ? props.src : '')
</script>

<template>
  <img
    :key="photo" :src="photo || '/rota-cerveja.svg'" :alt="photo ? '' : 'Ilustração genérica de cerveja'"
    referrerpolicy="no-referrer" decoding="async" @error="failed = photo">
</template>
