<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted } from 'vue'
import { Toaster } from 'vue-sonner'
import { onUnauthorized } from '~/api'
import { useCartStore } from '~/stores/cart'
import { useCmsStore } from '~/stores/cms'
import { useAuthStore } from '~/stores/auth'
import { useBackofficeStore } from '~/stores/backoffice'
import { useMenuStore } from '~/stores/menu'
import AnnouncementBar from '~/components/AnnouncementBar.vue'
import TheHeader from '~/components/TheHeader.vue'
import BackofficeShell from '~/components/backoffice/BackofficeShell.vue'
import ReceiptToast from '~/components/ui/ReceiptToast.vue'

const TheFooter = defineAsyncComponent(() => import('~/components/TheFooter.vue'))
const CartDrawer = defineAsyncComponent(() => import('~/components/CartDrawer.vue'))
const MobileDrawer = defineAsyncComponent(() => import('~/components/MobileDrawer.vue'))
const SearchModal = defineAsyncComponent(() => import('~/components/SearchModal.vue'))
const ProductDetailModal = defineAsyncComponent(() => import('~/components/ProductDetailModal.vue'))
const AuthModal = defineAsyncComponent(() => import('~/components/AuthModal.vue'))
const FaqDrawer = defineAsyncComponent(() => import('~/components/FaqDrawer.vue'))
const AuroraBackground = defineAsyncComponent(() => import('~/components/ui/AuroraBackground.vue'))

const cartStore = useCartStore()
const cmsStore = useCmsStore()
const authStore = useAuthStore()
const backofficeStore = useBackofficeStore()
const menuStore = useMenuStore()
const route = useRoute()
const router = useRouter()

const activePath = computed(() => router.currentRoute.value.path || route.path)
const isBackofficeRoute = computed(() => activePath.value.startsWith('/backoffice'))
const isGatewayRoute = computed(() => activePath.value.startsWith('/payment/gateway'))
const isBackofficeLogin = computed(
  () => activePath.value.replace(/\/+$/, '') === '/backoffice/login'
)
const isStorefrontNotFoundRoute = computed(() =>
  Boolean((router.currentRoute.value.meta.storefrontNotFound ?? route.meta.storefrontNotFound) && !isBackofficeRoute.value)
)
const showsBackofficeShell = computed(() => isBackofficeRoute.value && !isBackofficeLogin.value)
const showsStorefrontChrome = computed(
  () => !isBackofficeRoute.value && !isGatewayRoute.value && !isStorefrontNotFoundRoute.value
)

const backofficeMeta = computed(() => {
  const meta = (router.currentRoute.value.meta.backoffice ?? route.meta.backoffice) as
    | { title?: string; subtitle?: string }
    | undefined
  return {
    title: meta?.title ?? 'پنل مدیریت پیتزا پابلو',
    subtitle: meta?.subtitle,
  }
})

const runtimeConfig = useRuntimeConfig()
const siteUrl = computed(() => String(runtimeConfig.public.siteUrl).replace(/\/+$/, ''))

const canonicalUrl = computed(() => {
  const path = activePath.value.replace(/\/+$/, '')
  const canonicalPath = path === '/products' ? '/menu' : path
  return `${siteUrl.value}${canonicalPath || '/'}`
})

const restaurantJsonLd = computed(() => {
  const footer = cmsStore.footerSection
  const status = cmsStore.restaurantStatus
  const sameAs = (footer?.social_links ?? []).map(link => link.url).filter(Boolean)

  return {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: 'پیتزا پابلو',
    url: `${siteUrl.value}/`,
    image: `${siteUrl.value}/img/homepage.webp`,
    servesCuisine: ['پیتزا', 'برگر', 'پاستا', 'سالاد'],
    priceRange: '$$',
    hasMenu: `${siteUrl.value}/menu`,
    acceptsReservations: false,
    telephone: cmsStore.supportPhone || footer?.phone || undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: cmsStore.address,
      addressCountry: 'IR',
    },
    openingHoursSpecification: status
      ? [{
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
          opens: status.open_time,
          closes: status.close_time,
        }]
      : undefined,
    sameAs: sameAs.length > 0 ? sameAs : undefined,
  }
})

useHead({
  link: [{ rel: 'canonical', href: canonicalUrl }],
  meta: computed(() => [
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: 'پیتزا پابلو' },
    { property: 'og:locale', content: 'fa_IR' },
    { property: 'og:url', content: canonicalUrl.value },
    { property: 'og:image', content: `${siteUrl.value}/img/homepage.webp` },
    ...(isBackofficeRoute.value ? [{ name: 'robots', content: 'noindex, nofollow' }] : []),
  ]),
  script: computed(() =>
    isBackofficeRoute.value
      ? []
      : [{ type: 'application/ld+json', innerHTML: JSON.stringify(restaurantJsonLd.value) }]
  ),
})

let unsubscribeUnauthorized: (() => void) | null = null

if (import.meta.server && !isBackofficeRoute.value) await cmsStore.fetchAll()

onMounted(async () => {
  unsubscribeUnauthorized = onUnauthorized(area => {
    if (area === 'backoffice') {
      backofficeStore.handleSessionExpired()
    } else {
      authStore.handleSessionExpired()
    }
  })
  cartStore.initFromStorage()
  await Promise.all([
    cmsStore.fetchAll(),
    authStore.hydrateSession(),
    isBackofficeRoute.value ? backofficeStore.hydrateSession() : Promise.resolve(),
    menuStore.fetchMenu(),
  ])
})

onUnmounted(() => {
  unsubscribeUnauthorized?.()
  unsubscribeUnauthorized = null
})
</script>

<template>
  <div
    class="relative min-h-screen flex flex-col selection:bg-[var(--color-brand-red-soft)] selection:text-[var(--color-brand-red)]"
    :class="isBackofficeRoute ? 'bg-[#F3F1ED] text-[#141414]' : 'bg-white text-[var(--color-text-primary)]'"
  >
    <a
      href="#main-content"
      class="visually-hidden focus:fixed focus:top-3 focus:start-3 focus:z-[120] focus:rounded-full focus:bg-[var(--color-brand-red)] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
    >
      رفتن به محتوای اصلی
    </a>

    <AuroraBackground v-if="showsStorefrontChrome" as-backdrop />

    <AnnouncementBar v-if="showsStorefrontChrome" class="relative z-20" />
    <TheHeader v-if="showsStorefrontChrome" class="relative z-20" />

    <BackofficeShell
      v-if="showsBackofficeShell"
      :title="backofficeMeta.title"
      :subtitle="backofficeMeta.subtitle"
    >
      <template #header-actions>
        <div id="backoffice-header-actions" class="flex flex-wrap items-center gap-2" />
      </template>
      <NuxtPage />
    </BackofficeShell>

    <div
      v-else
      id="main-content"
      tabindex="-1"
      class="flex-1 relative z-10 outline-none"
    >
      <NuxtPage />
    </div>

    <TheFooter
      v-if="showsStorefrontChrome && route.path !== '/'"
      class="relative z-10"
    />

    <template v-if="showsStorefrontChrome">
      <CartDrawer />
      <MobileDrawer />
      <SearchModal />
      <ProductDetailModal />
      <AuthModal />
      <FaqDrawer />
    </template>

    <ReceiptToast />

    <Toaster
      position="bottom-left"
      dir="rtl"
      :toast-options="{
        style: {
          fontFamily: 'var(--font-persian)',
          borderRadius: '16px',
          border: '1px solid var(--color-border-subtle)',
          boxShadow: 'var(--shadow-md)',
          background: '#FFFFFF',
          color: 'var(--color-text-primary)',
        },
      }"
    />
  </div>
</template>
