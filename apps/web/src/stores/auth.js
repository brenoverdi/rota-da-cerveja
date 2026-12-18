import { defineStore } from 'pinia'
import apiService from '@/services/api'

const verificationKey = 'rota-email-verification'

function readVerification() {
  try { return JSON.parse(sessionStorage.getItem(verificationKey) || 'null') }
  catch { return null }
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: JSON.parse(localStorage.getItem('user') || 'null'),
    loading: false,
    error: null,
    pendingVerification: readVerification(),
  }),

  getters: {
    isLoggedIn: (state) => !!state.user && !!localStorage.getItem('access_token'),
    isAuthenticated: (state) => !!state.user && !!localStorage.getItem('access_token'),
    currentUser: (state) => state.user,
    needsVerification: (state) => !!state.pendingVerification,
    isPremium: (state) => !!state.user?.isPremium,
  },

  actions: {
    rememberVerification(value) {
      this.pendingVerification = value
      try {
        if (value) sessionStorage.setItem(verificationKey, JSON.stringify(value))
        else sessionStorage.removeItem(verificationKey)
      } catch { /* Keep the pending verification in memory if tab storage is unavailable. */ }
    },

    async register(username, email, password, profileData = {}) {
      this.loading = true
      this.error = null
      try {
        const response = await apiService.register(username, email, password, profileData)
        this.rememberVerification(response.verification)
        return response
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.loading = false
      }
    },

    async verifyEmail(code) {
      this.loading = true
      this.error = null
      try {
        const response = await apiService.verifyEmail(this.pendingVerification.ticket, code)
        this.user = response.user
        this.rememberVerification(null)
        localStorage.setItem('user', JSON.stringify(response.user))
        return response
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.loading = false
      }
    },

    async resendEmailCode() {
      await apiService.resendEmailCode(this.pendingVerification.ticket)
      this.rememberVerification({ ...this.pendingVerification, sent: true })
    },

    async login(email, password) {
      this.loading = true
      this.error = null
      try {
        const response = await apiService.login(email, password)
        if (response.verification) {
          this.rememberVerification(response.verification)
          return response
        }
        this.rememberVerification(null)
        this.user = response.user
        localStorage.setItem('user', JSON.stringify(response.user))
        return response
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.loading = false
      }
    },

    async googleLogin(idToken) {
      this.loading = true
      this.error = null
      try {
        const response = await apiService.googleAuth(idToken)
        this.user = response.user
        localStorage.setItem('user', JSON.stringify(response.user))
        return response
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.loading = false
      }
    },

    async logout() {
      try { await apiService.logout() } catch (_) { /* ignore */ }
      this.user = null
      this.rememberVerification(null)
      localStorage.removeItem('user')
    },

    async initializeAuth() {
      if (!this.user || !localStorage.getItem('access_token')) return
      try {
        const response = await apiService.getMe()
        this.user = response.user
        localStorage.setItem('user', JSON.stringify(response.user))
      } catch {
        this.user = null
        localStorage.removeItem('user')
      }
    },

    async fetchUser() {
      if (!this.isLoggedIn) return
      this.loading = true
      try {
        const data = await apiService.getMe()
        this.user = data
        localStorage.setItem('user', JSON.stringify(data))
      } catch (err) {
        console.error('Failed to fetch profile', err)
      } finally {
        this.loading = false
      }
    },

  },
})

