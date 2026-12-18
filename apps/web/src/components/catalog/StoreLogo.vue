<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({ src: { type: String, default: '' } })
const failed = ref(false)
const image = computed(() => !failed.value && props.src ? props.src : '/rota-lupulo.png')
watch(() => props.src, () => { failed.value = false })
</script>

<template>
  <img class="store-logo" :src="image" alt="" referrerpolicy="no-referrer" @error="failed = true">
</template>

<style scoped>
.store-logo { object-fit:contain; object-position:center; flex:none; background:#fffef9; border-radius:4px; }
</style>
