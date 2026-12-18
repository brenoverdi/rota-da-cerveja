import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'
import { catalogUntappdRatings } from './dev/catalog-untappd.mjs'

export default defineConfig({
  // Untappd search runs only in the local development server.
  plugins: [vue(), catalogUntappdRatings()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false
      },
      '^/(cervejas|estilos|lojas|cervejarias|guias|robots\.txt|sitemap\.xml)(?:[/?]|$)': {
        target: 'http://localhost:3001',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  }
})
