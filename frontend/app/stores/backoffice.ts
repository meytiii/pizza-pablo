import { defineStore } from 'pinia'
import { backofficeApi, session } from '~/api'
import type { StaffProfile } from '~/types'

let hydratePromise: Promise<void> | null = null

export const useBackofficeStore = defineStore('backoffice', {
  state: () => ({
    staff: null as StaffProfile | null,
    csrfToken: null as string | null,
    hydrated: false,
  }),

  getters: {
    isAuthenticated: (state): boolean =>
      Boolean(state.staff && state.staff.is_staff && state.csrfToken),
    isSuperuser: (state): boolean =>
      Boolean(state.staff && state.staff.is_superuser && state.csrfToken),
    isManager: (state): boolean =>
      Boolean(state.staff && state.csrfToken && state.staff.staff_role === 'MANAGER'),
  },

  actions: {
    async hydrateSession() {
      if (this.hydrated) return
      if (hydratePromise) return hydratePromise
      hydratePromise = (async () => {
        try {
          this.staff = await backofficeApi.auth.me()
          this.csrfToken = session.read().csrfToken ?? session.csrfFromCookie()
        } catch {
          this.staff = null
          this.csrfToken = null
        } finally {
          this.hydrated = true
          hydratePromise = null
        }
      })()
      return hydratePromise
    },

    async login(phone: string, password: string) {
      const res = await backofficeApi.auth.login({ phone, password })
      this.staff = res.user
      this.csrfToken = res.csrf_token
      this.hydrated = true
      return res
    },

    async logout() {
      await backofficeApi.auth.logout()
      this.staff = null
      this.csrfToken = null
    },

    handleSessionExpired() {
      this.staff = null
      this.csrfToken = null
    },
  },
})
