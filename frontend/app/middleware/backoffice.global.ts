import { useBackofficeStore } from '~/stores/backoffice'

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  if (!to.path.startsWith('/backoffice')) return

  const nuxtApp = useNuxtApp()
  if (nuxtApp.isHydrating && nuxtApp.payload.serverRendered) return

  const backofficeStore = useBackofficeStore()
  await backofficeStore.hydrateSession()

  const normalizedPath = to.path.replace(/\/+$/, '')
  const isLoginRoute = normalizedPath === '/backoffice/login'

  if (isLoginRoute) {
    if (backofficeStore.isAuthenticated) {
      return navigateTo('/backoffice', { replace: true })
    }
    return
  }

  if (!backofficeStore.isAuthenticated) {
    return navigateTo('/backoffice/login', { replace: true })
  }
})
