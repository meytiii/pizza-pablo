import { defineStore } from 'pinia'
import { storefrontApi } from '~/api'
import { session } from '~/api'
import { useFavoritesStore } from '~/stores/favorites'
import { useNotificationsStore } from '~/stores/notifications'
import type {
  CustomerAddress,
  CustomerAddressPayload,
  CustomerProfile,
  CustomerProfileUpdatePayload,
} from '~/types'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as CustomerProfile | null,
    accessToken: null as string | null,
    refreshToken: null as string | null,
    addresses: [] as CustomerAddress[],
    hydrated: false,
    loadingAddresses: false,
    authModalOpen: false,
    pendingDevOtp: null as string | null,
    onAuthenticatedCallback: null as (() => void) | null,
  }),

  getters: {
    isAuthenticated: (state): boolean => Boolean(state.user && state.accessToken),
    isSuperuser: (state): boolean =>
      Boolean(state.user && state.accessToken && state.user.is_superuser && !state.user.is_blocked),
    defaultAddress: (state): CustomerAddress | null => {
      return state.addresses.find(a => a.is_default) ?? state.addresses[0] ?? null
    },
    isAddressLimitReached: (state): boolean => state.addresses.length >= 4,
  },

  actions: {
    openAuthModal(onSuccess?: () => void) {
      this.onAuthenticatedCallback = onSuccess ?? null
      this.authModalOpen = true
    },

    closeAuthModal() {
      this.authModalOpen = false
      this.onAuthenticatedCallback = null
    },

    async hydrateSession() {
      if (this.hydrated) return
      try {
        const stored = session.read()
        if (stored.accessToken) {
          this.accessToken = stored.accessToken
          this.refreshToken = stored.refreshToken
          this.user = await storefrontApi.auth.me()
          await Promise.all([
            this.fetchAddresses(),
            useNotificationsStore().fetchUnreadCount(),
            useFavoritesStore().fetchFavorites(),
          ])
        }
      } catch {
        this.user = null
        this.accessToken = null
        this.refreshToken = null
        this.addresses = []
        useNotificationsStore().reset()
        useFavoritesStore().reset()
      } finally {
        this.hydrated = true
      }
    },

    async requestOtp(phone: string) {
      const res = await storefrontApi.auth.requestOtp({ phone })
      this.pendingDevOtp = res.dev_code ?? null
      return res
    },

    async verifyOtp(phone: string, code: string) {
      const res = await storefrontApi.auth.verifyOtp({ phone, code })
      this.user = res.user
      this.accessToken = res.access
      this.refreshToken = res.refresh
      this.pendingDevOtp = null
      await Promise.all([
        this.fetchAddresses(),
        useNotificationsStore().fetchUnreadCount(),
        useFavoritesStore().fetchFavorites(true),
      ])
      const cb = this.onAuthenticatedCallback
      this.authModalOpen = false
      this.onAuthenticatedCallback = null
      if (cb) cb()
      return res
    },

    async refreshMe() {
      if (!this.isAuthenticated) return null
      this.user = await storefrontApi.auth.me()
      return this.user
    },

    async updateProfile(payload: CustomerProfileUpdatePayload): Promise<CustomerProfile> {
      const updated = await storefrontApi.auth.updateMe(payload)
      this.user = updated
      return updated
    },

    async logout() {
      await storefrontApi.auth.logout()
      this.user = null
      this.accessToken = null
      this.refreshToken = null
      this.addresses = []
      useNotificationsStore().reset()
      useFavoritesStore().reset()
    },

    handleSessionExpired() {
      if (!this.user && !this.accessToken && !this.refreshToken) return
      this.user = null
      this.accessToken = null
      this.refreshToken = null
      this.addresses = []
      this.pendingDevOtp = null
      this.onAuthenticatedCallback = null
      this.authModalOpen = false
      useNotificationsStore().reset()
      useFavoritesStore().reset()
    },

    async fetchAddresses() {
      if (!this.isAuthenticated) {
        this.addresses = []
        return
      }
      this.loadingAddresses = true
      try {
        this.addresses = await storefrontApi.auth.listAddresses()
      } finally {
        this.loadingAddresses = false
      }
    },

    async addAddress(payload: CustomerAddressPayload): Promise<CustomerAddress> {
      const created = await storefrontApi.auth.createAddress(payload)
      await this.fetchAddresses()
      return created
    },

    async updateAddress(
      id: number,
      payload: Partial<CustomerAddressPayload>
    ): Promise<CustomerAddress> {
      const updated = await storefrontApi.auth.updateAddress(id, payload)
      await this.fetchAddresses()
      return updated
    },

    async removeAddress(id: number): Promise<void> {
      await storefrontApi.auth.deleteAddress(id)
      await this.fetchAddresses()
    },

    async setDefaultAddress(id: number): Promise<CustomerAddress> {
      const updated = await storefrontApi.auth.setDefaultAddress(id)
      await this.fetchAddresses()
      return updated
    },
  },
})
