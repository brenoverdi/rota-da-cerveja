<script setup>
import { onMounted, ref } from 'vue'
import api from '../services/api'

const shops = ref([])
const loading = ref(true)
const loadError = ref(false)

onMounted(async () => {
  try {
    const result = await api.getShops()
    shops.value = result.shops || []
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section class="my-12" aria-labelledby="online-shops-title">
    <div class="mb-6">
      <h2 id="online-shops-title" class="border-l-4 border-amber-500 py-1 pl-4 text-3xl font-bold tracking-tight text-gray-900">
        Lojas brasileiras
      </h2>
      <p class="mt-2 max-w-2xl text-gray-600">
        Consulte os sites oficiais das lojas. Ainda não há preços nem estoque confirmados para comparação.
      </p>
    </div>

    <p v-if="loading" class="text-gray-600" role="status">Carregando lojas…</p>
    <p v-else-if="loadError" class="text-gray-600" role="status">
      Não foi possível carregar as lojas agora. Nenhum preço ou estoque foi confirmado.
    </p>
    <p v-else-if="shops.length === 0" class="text-gray-600" role="status">
      Nenhuma loja está disponível no diretório agora.
    </p>

    <ul v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <li
        v-for="shop in shops"
        :key="shop.id"
        class="flex items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div>
          <h3 class="text-lg font-semibold text-gray-900">{{ shop.name }}</h3>
          <p class="mt-1 text-sm text-gray-600">Preço e estoque ainda não confirmados</p>
        </div>
        <a
          :href="shop.websiteUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="shrink-0 rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-white transition hover:bg-amber-600"
        >
          Site oficial
          <span class="sr-only"> da {{ shop.name }}</span>
        </a>
      </li>
    </ul>
  </section>
</template>
