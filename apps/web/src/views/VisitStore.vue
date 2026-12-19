<script setup>
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import api from '@/services/api'
const route = useRoute()
const status = ref('Conferindo a oferta na loja…')
onMounted(async () => {
  try {
    // The destination is resolved server-side after enforcing quota and plan.
    const { url } = await api.visitRetailOffer(route.params.label, route.params.offer)
    if (new URL(url).protocol !== 'https:') throw new Error('Destino inválido')
    const policy = document.createElement('meta')
    policy.name = 'referrer'
    policy.content = 'no-referrer'
    document.head.append(policy)
    location.replace(url)
  } catch (error) {
    status.value = error.message || 'Oferta indisponível. Volte ao catálogo para tentar novamente.'
  }
})
</script>
<template><main class="p-8"><p role="status">{{ status }}</p><a href="/catalogo">Voltar ao catálogo</a></main></template>
