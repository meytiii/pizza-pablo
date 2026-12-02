<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import {
  Search,
  Menu as MenuIcon,
  ChefHat,
  ReceiptText,
  User,
  Bell,
  CheckCheck,
  ShieldCheck,
  Settings,
} from 'lucide-vue-next'
import { useCartStore } from '~/stores/cart'
import { useUiStore } from '~/stores/ui'
import { useCmsStore } from '~/stores/cms'
import { useAuthStore } from '~/stores/auth'
import { useBackofficeStore } from '~/stores/backoffice'
import { useNotificationsStore } from '~/stores/notifications'
import { subscribeOrderStream } from '~/services/api'
import type { CustomerNotification } from '~/types'
import { usePersian } from '~/composables/usePersian'
import GooeyButton from '~/components/ui/GooeyButton.vue'

const cartStore = useCartStore()
const uiStore = useUiStore()
const cmsStore = useCmsStore()
const authStore = useAuthStore()
const backofficeStore = useBackofficeStore()
const notificationsStore = useNotificationsStore()
const { toPersianDigits, formatToman, formatDateTime } = usePersian()
const route = useRoute()
const isSuperuser = computed(() => authStore.isSuperuser || backofficeStore.isSuperuser)

const notificationsOpen = ref(false)
const notificationsMenuRef = ref<HTMLElement | null>(null)
let unsubscribeNotifications: (() => void) | null = null

const toggleNotificationsPopover = async () => {
  notificationsOpen.value = !notificationsOpen.value
  if (notificationsOpen.value) {
    await notificationsStore.fetchNotifications({ reset: true, filter: 'all', limit: 10 })
  }
}

const closeNotificationsPopover = () => {
  notificationsOpen.value = false
}

const handleDocumentClick = (e: MouseEvent) => {
  if (
    notificationsOpen.value &&
    notificationsMenuRef.value &&
    !notificationsMenuRef.value.contains(e.target as Node)
  ) {
    closeNotificationsPopover()
  }
}

const handleDocumentKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && notificationsOpen.value) {
    closeNotificationsPopover()
  }
}

const handleNotificationClick = async (item: CustomerNotification) => {
  if (!item.is_read) {
    await notificationsStore.markRead(item.id)
  }
  closeNotificationsPopover()
  if (item.order_id !== null) {
    await navigateTo(`/orders/${item.order_id}`)
  } else {
    await navigateTo('/account?tab=notifications')
  }
}

interface NavLinkItem {
  label: string
  href: string
  id: string
  icon?: any
  svg?: string
  keepColor?: boolean
}

const navLinks: NavLinkItem[] = [
  { label: 'صفحه اصلی', href: '/', id: 'home', svg: '/svg/home.svg' },
  { label: 'منوی غذا', href: '/menu', id: 'menu', svg: '/svg/knife_fork.svg' },
  { label: 'گردونه شانس', href: '/lucky-wheel', id: 'lucky-wheel', svg: '/svg/lucky_wheel.svg', keepColor: true },
  { label: 'سفارش‌ها', href: '/orders', id: 'orders', icon: ReceiptText },
  { label: 'درباره ما', href: '/about', id: 'about', icon: ChefHat },
]

const brandName = computed(() => cmsStore.headerSection?.restaurant_name || 'پیتزا پابلو')
const brandTagline = computed(() => cmsStore.headerSection?.tagline || 'طعم اصیل و ارگانیک')
const brandLogo = computed(() => cmsStore.headerSection?.logo_url || '/svg/chef.svg')

const activeHref = ref(route.path)
const navRef = ref<HTMLElement | null>(null)
const linkRefs = new Map<string, HTMLElement>()

const setLinkRef = (el: any, href: string) => {
  if (el) {
    linkRefs.set(href, el as HTMLElement)
  } else {
    linkRefs.delete(href)
  }
}

const lampStyle = reactive({
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  opacity: 0,
})
const lampReady = ref(false)

const updateLampPosition = () => {
  if (!activeHref.value || !navRef.value) {
    lampStyle.opacity = 0
    return
  }
  const el = linkRefs.get(activeHref.value)
  if (!el) {
    lampStyle.opacity = 0
    return
  }

  const navRect = navRef.value.getBoundingClientRect()
  const elRect = el.getBoundingClientRect()

  lampStyle.left = elRect.left - navRect.left
  lampStyle.top = elRect.top - navRect.top
  lampStyle.width = elRect.width
  lampStyle.height = elRect.height
  lampStyle.opacity = 1
  lampReady.value = true
}

const handleNavClick = (href: string) => {
  uiStore.closeMobileMenu()
  activeHref.value = href
  nextTick(() => updateLampPosition())
  navigateTo(href)
}

const goToTop = () => {
  uiStore.closeMobileMenu()
  activeHref.value = '/'
  nextTick(() => updateLampPosition())
  navigateTo('/')
}

watch(
  () => route.path,
  (newPath) => {
    if (newPath.startsWith('/products')) {
      activeHref.value = '/menu'
    } else if (newPath.startsWith('/orders')) {
      activeHref.value = '/orders'
    } else {
      activeHref.value = newPath
    }
    closeNotificationsPopover()
    nextTick(() => updateLampPosition())
  },
  { immediate: true }
)

onMounted(() => {
  nextTick(() => {
    updateLampPosition()
    window.addEventListener('resize', updateLampPosition, { passive: true })
    document.addEventListener('click', handleDocumentClick)
    document.addEventListener('keydown', handleDocumentKeydown)
    if (document.fonts) {
      document.fonts.ready.then(() => updateLampPosition())
    }
  })
  unsubscribeNotifications = subscribeOrderStream((event) => {
    if (authStore.isAuthenticated && event.event_type === 'notification.created') {
      notificationsStore.handleStreamEvent(event)
    }
  })
})

onUnmounted(() => {
  window.removeEventListener('resize', updateLampPosition)
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleDocumentKeydown)
  if (unsubscribeNotifications) {
    unsubscribeNotifications()
    unsubscribeNotifications = null
  }
})
</script>

<template>
  <header
    class="no-print sticky top-0 z-40 w-full transition-[top] duration-250 ease-[var(--ease-out)] md:top-4 md:z-50"
    role="banner"
  >
    <div class="hidden w-full px-4 md:block">
      <div
        class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 rounded-full border border-[#262626] bg-[#141414]/95 px-5 shadow-[var(--shadow-lg)] backdrop-blur-md"
      >
      <a
        href="/"
        @click.prevent="goToTop"
        class="group flex items-center gap-3 transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] cursor-pointer shrink-0"
        aria-label="صفحه اصلی پیتزا پابلو"
      >
        <div
          class="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-brand-red)] text-white shadow-sm transition-colors group-hover:bg-[var(--color-brand-red-light)]"
        >
          <img
            :src="brandLogo"
            :alt="brandName"
            width="24"
            height="24"
            class="h-6 w-6 filter invert brightness-0 object-contain"
          />
        </div>
        <div class="flex flex-col">
          <span class="text-base font-bold tracking-tight text-white">
            {{ brandName }}
          </span>
          <span class="text-[11px] font-medium text-[var(--color-accent-yellow)]">
            {{ brandTagline }}
          </span>
        </div>
      </a>

      <nav
        ref="navRef"
        class="relative flex items-center gap-0.5 lg:gap-1"
        aria-label="ناوبری اصلی"
      >
        <div
          v-if="lampReady"
          class="pointer-events-none absolute z-0 rounded-full transition-[left,top,width,height,opacity] duration-250 ease-[var(--ease-out)]"
          :style="{
            left: `${lampStyle.left}px`,
            top: `${lampStyle.top}px`,
            width: `${lampStyle.width}px`,
            height: `${lampStyle.height}px`,
            opacity: lampStyle.opacity,
          }"
          aria-hidden="true"
        >
          <div class="h-full w-full rounded-full bg-[var(--color-brand-red)]" />
          <div
            class="absolute -top-1.5 left-1/2 -translate-x-1/2 w-8 h-1 rounded-t-full bg-[var(--color-accent-yellow)]"
          />
        </div>

        <a
          v-for="link in navLinks"
          :key="link.href"
          :ref="(el) => setLinkRef(el, link.href)"
          :href="link.href"
          :aria-current="activeHref === link.href ? 'page' : undefined"
          @click.prevent="handleNavClick(link.href)"
          class="touch-target relative z-10 flex items-center gap-1.5 px-3 py-1.5 text-xs lg:text-sm font-semibold transition-[color,background-color,transform] duration-200 ease-[var(--ease-out)] active:scale-[0.97] rounded-full cursor-pointer select-none whitespace-nowrap group"
          :class="
            activeHref === link.href
              ? 'text-white'
              : 'text-white/80 hover:text-white hover:bg-white/10'
          "
        >
          <img
            v-if="link.svg"
            :src="link.svg"
            alt=""
            width="18"
            height="18"
            aria-hidden="true"
            class="w-[18px] h-[18px] shrink-0 transition-[transform,opacity] duration-200 ease-[var(--ease-out)] object-contain"
            :class="[
              link.keepColor ? '' : 'filter brightness-0 invert',
              activeHref === link.href ? 'scale-105 opacity-100' : 'opacity-80 group-hover:opacity-100',
            ]"
          />
          <component
            :is="link.icon"
            v-else-if="link.icon"
            :size="15"
            :stroke-width="2"
            aria-hidden="true"
            class="shrink-0 transition-transform duration-200 ease-[var(--ease-out)]"
            :class="activeHref === link.href ? 'scale-105 text-white' : 'opacity-80'"
          />
          <span>{{ link.label }}</span>
        </a>
      </nav>

      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          @click="uiStore.toggleSearch"
          class="touch-target flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--color-brand-red)] hover:bg-[var(--color-brand-red)] active:scale-[0.97]"
          aria-label="جستجوی غذاها"
        >
          <Search :size="18" :stroke-width="1.75" aria-hidden="true" />
        </button>

        <div
          v-if="authStore.isAuthenticated"
          ref="notificationsMenuRef"
          class="relative"
        >
          <button
            type="button"
            @click="toggleNotificationsPopover"
            :aria-expanded="notificationsOpen"
            aria-controls="header-notifications-popover"
            aria-label="اعلان‌ها"
            class="touch-target relative flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--color-brand-red)] hover:bg-white/15 active:scale-[0.97]"
          >
            <Bell :size="18" :stroke-width="1.75" aria-hidden="true" />
            <span
              v-if="notificationsStore.unreadCount > 0"
              class="absolute -top-1.5 -end-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-brand-red)] px-1 text-[10px] font-bold text-white shadow-xs"
            >
              {{ toPersianDigits(notificationsStore.unreadCount) }}
            </span>
          </button>

          <Transition
            enter-active-class="transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
            enter-from-class="opacity-0 scale-95"
            enter-to-class="opacity-100 scale-100"
            leave-active-class="transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
            leave-from-class="opacity-100 scale-100"
            leave-to-class="opacity-0 scale-95"
          >
            <div
              v-if="notificationsOpen"
              id="header-notifications-popover"
              role="region"
              aria-label="فهرست اعلان‌ها"
              style="transform-origin: top left"
              class="absolute top-12 end-0 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--color-border-subtle)] bg-white text-[var(--color-text-primary)] shadow-[var(--shadow-lg)] overflow-hidden"
            >
              <div class="flex items-center justify-between border-b border-[var(--color-border-subtle)] px-4 py-3">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-extrabold text-[var(--color-brand-black)]">اعلان‌ها</span>
                  <span
                    v-if="notificationsStore.unreadCount > 0"
                    class="rounded-full bg-[var(--color-brand-red-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-brand-red)]"
                  >
                    {{ toPersianDigits(notificationsStore.unreadCount) }} خوانده‌نشده
                  </span>
                </div>
                <button
                  v-if="notificationsStore.unreadCount > 0"
                  type="button"
                  :disabled="notificationsStore.markingAll"
                  @click="notificationsStore.markAllRead()"
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-[var(--color-brand-red)] hover:bg-[var(--color-brand-red-soft)] active:scale-[0.97] disabled:opacity-50"
                >
                  <CheckCheck :size="13" aria-hidden="true" />
                  <span>خواندن همه</span>
                </button>
              </div>

              <div class="max-h-[min(22rem,calc(100dvh-7rem))] overflow-y-auto overscroll-contain divide-y divide-[var(--color-border-subtle)]">
                <div
                  v-if="notificationsStore.loading && notificationsStore.items.length === 0"
                  class="p-6 text-center text-xs text-[var(--color-text-secondary)]"
                >
                  در حال دریافت اعلان‌ها...
                </div>

                <div
                  v-else-if="notificationsStore.items.length === 0"
                  class="p-6 text-center text-xs text-[var(--color-text-secondary)]"
                >
                  هنوز اعلانی برای شما ثبت نشده است.
                </div>

                <button
                  v-for="item in notificationsStore.items.slice(0, 8)"
                  :key="item.id"
                  type="button"
                  @click="handleNotificationClick(item)"
                  class="w-full text-start px-4 py-3 transition-colors hover:bg-[var(--color-surface-soft)]"
                  :class="item.is_read ? 'bg-white opacity-80' : 'bg-[var(--color-brand-red-soft)]/35'"
                >
                  <div class="flex items-start justify-between gap-2">
                    <p class="text-xs font-bold text-[var(--color-brand-black)]">
                      {{ item.title }}
                    </p>
                    <span
                      v-if="!item.is_read"
                      class="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--color-brand-red)]"
                      aria-label="خوانده‌نشده"
                    />
                  </div>
                  <p class="mt-1 text-[11px] leading-relaxed text-[var(--color-text-secondary)] line-clamp-2">
                    {{ item.message }}
                  </p>
                  <p class="mt-1 text-[10px] text-[var(--color-text-muted)]">
                    {{ formatDateTime(item.created_at) }}
                  </p>
                </button>
              </div>

              <div class="border-t border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/60 p-2.5 text-center">
                <NuxtLink
                  to="/account?tab=notifications"
                  @click="closeNotificationsPopover"
                  class="block w-full rounded-xl py-1.5 text-xs font-bold text-[var(--color-brand-red)] hover:bg-white transition-colors"
                >
                  مشاهده همه اعلان‌ها در حساب کاربری
                </NuxtLink>
              </div>
            </div>
          </Transition>
        </div>

        <template v-if="isSuperuser">
          <NuxtLink
            to="/backoffice"
            class="touch-target hidden md:inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--color-accent-yellow)]/45 bg-[var(--color-accent-yellow)]/15 px-3 text-xs font-bold text-[var(--color-accent-yellow)] transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--color-accent-yellow)] hover:bg-[var(--color-accent-yellow)]/25 active:scale-[0.97] whitespace-nowrap"
          >
            <ShieldCheck :size="15" aria-hidden="true" />
            <span>پنل مدیریت</span>
          </NuxtLink>
          <NuxtLink
            to="/backoffice/cms"
            class="touch-target hidden md:inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-bold text-white transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--color-brand-red)] hover:bg-white/15 active:scale-[0.97] whitespace-nowrap"
          >
            <Settings :size="15" aria-hidden="true" />
            <span>CMS</span>
          </NuxtLink>
        </template>

        <NuxtLink
          v-if="authStore.isAuthenticated"
          to="/account"
          class="touch-target flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-bold text-white transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--color-brand-red)] hover:bg-white/15 active:scale-[0.97] whitespace-nowrap"
          aria-label="حساب کاربری و آدرس‌ها"
        >
          <User :size="15" aria-hidden="true" class="text-[var(--color-accent-yellow)]" />
          <span class="hidden xl:inline">{{ authStore.user?.full_name || toPersianDigits(authStore.user?.phone) }}</span>
        </NuxtLink>

        <button
          v-else
          type="button"
          @click="authStore.openAuthModal()"
          class="touch-target flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-bold text-white transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--color-brand-red)] hover:bg-white/15 active:scale-[0.97] whitespace-nowrap"
        >
          <User :size="15" aria-hidden="true" class="text-[var(--color-accent-yellow)]" />
          <span>ورود</span>
        </button>

        <button
          type="button"
          @click="cartStore.toggleCart"
          class="touch-target group relative flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 text-xs font-medium text-white shadow-sm transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--color-accent-orange)] hover:bg-white/15 active:scale-[0.97] select-none whitespace-nowrap"
          aria-label="مشاهده سبد خرید"
        >
          <div class="relative flex items-center justify-center">
            <img
              src="/svg/cart.svg"
              alt=""
              width="20"
              height="20"
              aria-hidden="true"
              class="h-5 w-5 object-contain filter brightness-0 invert"
            />
            <span
              v-if="cartStore.totalCount > 0"
              :key="cartStore.totalCount"
              class="nav-cart-badge absolute -top-2.5 -end-2.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-accent-yellow)] px-1 text-[11px] font-bold text-[#141414] shadow-xs"
              aria-live="polite"
            >
              {{ toPersianDigits(cartStore.totalCount) }}
            </span>
          </div>
          <span v-if="cartStore.subtotal > 0" class="hidden font-bold lg:inline text-white">
            {{ formatToman(cartStore.subtotal) }}
          </span>
          <span v-else class="text-xs text-white/80">
            سبد خرید
          </span>
        </button>

        <GooeyButton
          variant="primary"
          size="sm"
          aria-label="سفارش آنلاین"
          class="ps-3.5 pe-4 whitespace-nowrap"
          @click="handleNavClick('/menu')"
        >
          <img
            src="/svg/order.svg"
            alt=""
            width="18"
            height="18"
            aria-hidden="true"
            class="h-4.5 w-4.5 object-contain"
          />
          <span>سفارش</span>
        </GooeyButton>
      </div>
      </div>
    </div>

    <div
      class="flex h-14 w-full items-center justify-between border-b border-[#262626] bg-[#141414]/95 px-4 text-white backdrop-blur-md md:hidden"
    >
    <button
      type="button"
      @click="uiStore.toggleMobileMenu"
      class="touch-target flex h-11 items-center gap-1.5 rounded-full px-2 text-white active:bg-white/10"
      aria-label="باز کردن منوی موبایل"
    >
      <MenuIcon :size="20" :stroke-width="1.75" aria-hidden="true" />
      <span class="text-xs font-bold">منو</span>
    </button>

    <a
      href="/"
      @click.prevent="goToTop"
      class="flex items-center gap-2 cursor-pointer"
      :aria-label="brandName"
    >
      <div
        class="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-brand-red)] text-white"
      >
        <img
          :src="brandLogo"
          :alt="brandName"
          width="20"
          height="20"
          class="h-5 w-5 filter invert brightness-0 object-contain"
        />
      </div>
      <span class="text-base font-bold text-white">
        {{ brandName }}
      </span>
    </a>

    <div class="flex items-center gap-1">
      <button
        type="button"
        @click="uiStore.toggleSearch"
        class="touch-target flex h-10 w-10 items-center justify-center rounded-full text-white active:bg-white/10"
        aria-label="جستجو"
      >
        <Search :size="20" :stroke-width="1.75" aria-hidden="true" />
      </button>

      <NuxtLink
        v-if="authStore.isAuthenticated"
        to="/account?tab=notifications"
        class="touch-target relative flex h-11 w-11 items-center justify-center rounded-full text-white active:bg-white/10"
        aria-label="اعلان‌ها"
      >
        <Bell :size="19" :stroke-width="1.75" aria-hidden="true" />
        <span
          v-if="notificationsStore.unreadCount > 0"
          class="absolute top-1.5 end-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-brand-red)] px-1 text-[10px] font-bold text-white"
        >
          {{ toPersianDigits(notificationsStore.unreadCount) }}
        </span>
      </NuxtLink>

      <button
        type="button"
        @click="authStore.isAuthenticated ? navigateTo('/account') : authStore.openAuthModal()"
        class="touch-target flex h-10 w-10 items-center justify-center rounded-full text-white active:bg-white/10"
        :aria-label="authStore.isAuthenticated ? 'حساب کاربری' : 'ورود'"
      >
        <User :size="20" :stroke-width="1.75" aria-hidden="true" />
      </button>
    </div>
    </div>
  </header>
</template>
