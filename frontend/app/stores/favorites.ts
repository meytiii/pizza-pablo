import { defineStore } from 'pinia'
import { storefrontApi } from '~/services/api'
import { useAuthStore } from '~/stores/auth'
import type { ProductSummaryPublic } from '~/types'

export const useFavoritesStore = defineStore('favorites', {
  state: () => ({
    items: [] as ProductSummaryPublic[],
    favoriteIds: [] as number[],
    loading: false,
    loaded: false,
    error: null as string | null,
    togglingIds: {} as Record<number, boolean>,
  }),

  getters: {
    favoriteIdSet: (state): Set<number> => new Set(state.favoriteIds),
    isFavorite:
      state =>
      (productId: number): boolean =>
        state.favoriteIds.includes(productId),
    isToggling:
      state =>
      (productId: number): boolean =>
        Boolean(state.togglingIds[productId]),
  },

  actions: {
    async fetchFavorites(force = false) {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated) {
        this.reset()
        return
      }
      if (this.loaded && !force) return
      this.loading = true
      this.error = null
      try {
        const list = await storefrontApi.catalog.listFavorites()
        this.items = list
        this.favoriteIds = list.map(p => p.id)
        this.loaded = true
      } catch (err: unknown) {
        this.error = err instanceof Error ? err.message : 'خطا در بارگذاری علاقه‌مندی‌ها'
      } finally {
        this.loading = false
      }
    },

    async toggleFavorite(productId: number): Promise<boolean> {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated) {
        authStore.openAuthModal(() => {
          void this.toggleFavorite(productId)
        })
        return false
      }
      if (this.togglingIds[productId]) {
        return this.favoriteIds.includes(productId)
      }
      const currentlyFav = this.favoriteIds.includes(productId)
      this.togglingIds[productId] = true
      try {
        if (currentlyFav) {
          await storefrontApi.catalog.removeFavorite(productId)
          this.favoriteIds = this.favoriteIds.filter(id => id !== productId)
          this.items = this.items.filter(p => p.id !== productId)
          return false
        }
        await storefrontApi.catalog.addFavorite(productId)
        if (!this.favoriteIds.includes(productId)) {
          this.favoriteIds = [productId, ...this.favoriteIds]
        }
        await this.fetchFavorites(true)
        return true
      } finally {
        delete this.togglingIds[productId]
      }
    },

    reset() {
      this.items = []
      this.favoriteIds = []
      this.loading = false
      this.loaded = false
      this.error = null
      this.togglingIds = {}
    },
  },
})
