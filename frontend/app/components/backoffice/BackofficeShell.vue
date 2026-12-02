<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  BarChart3,
  ChefHat,
  ExternalLink,
  Gift,
  LogOut,
  RotateCcw,
  ScrollText,
  Settings,
  ShoppingBag,
  Tag,
  UserCog,
  Users,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { resetMockEnvironment } from '~/services/mockDatabase'
import { backofficeApi, subscribeOrderStream } from '~/services/api'
import { runBackofficeReload } from '~/composables/useBackofficeReload'
import { useAuthStore } from '~/stores/auth'
import { useBackofficeStore } from '~/stores/backoffice'
import { useCmsStore } from '~/stores/cms'
import { useMenuStore } from '~/stores/menu'
import { useReceiptStore } from '~/stores/receipt'
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'
import type { DeliveryType, StaffRole } from '~/types'

defineProps<{
  title: string
  subtitle?: string
}>()

const route = useRoute()
const router = useRouter()
const backofficeStore = useBackofficeStore()
const cmsStore = useCmsStore()
const authStore = useAuthStore()
const menuStore = useMenuStore()
const receiptStore = useReceiptStore()
const { toPersianDigits, formatToman } = usePersian()

const resetting = ref(false)
let unsubscribeOrders: (() => void) | null = null

const navItems: Array<{
  to: string
  label: string
  icon?: any
  svg?: string
  minRole?: StaffRole
}> = [
  { to: '/backoffice', label: 'POS زنده آشپزخانه', icon: ChefHat },
  { to: '/backoffice/orders', label: 'سفارش‌ها و عودت', icon: ShoppingBag, minRole: 'CASHIER' },
  { to: '/backoffice/catalog', label: 'کاتالوگ و موجودی', svg: '/svg/knife_fork.svg' },
  { to: '/backoffice/analytics', label: 'تحلیل فروش', icon: BarChart3, minRole: 'MANAGER' },
  { to: '/backoffice/customers', label: 'مشتریان (CRM)', icon: Users },
  { to: '/backoffice/promo-codes', label: 'کدهای تخفیف', icon: Tag, minRole: 'MANAGER' },
  { to: '/backoffice/rewards', label: 'باشگاه جوایز', icon: Gift },
  { to: '/backoffice/staff', label: 'کارمندان', icon: UserCog, minRole: 'MANAGER' },
  { to: '/backoffice/audit-logs', label: 'گزارش عملیات', icon: ScrollText, minRole: 'MANAGER' },
  { to: '/backoffice/cms', label: 'تنظیمات و CMS', icon: Settings },
]

const STAFF_ROLE_RANK: Record<StaffRole, number> = {
  KITCHEN: 1,
  CASHIER: 2,
  MANAGER: 3,
}

const visibleNavItems = computed(() => {
  const currentRank = STAFF_ROLE_RANK[backofficeStore.staff?.staff_role ?? 'MANAGER']
  return navItems.filter(
    item => !item.minRole || currentRank >= STAFF_ROLE_RANK[item.minRole]
  )
})

function isActiveNav(path: string): boolean {
  if (path === '/backoffice') return route.path === '/backoffice'
  return route.path.startsWith(path)
}

async function handleLogout() {
  await backofficeStore.logout()
  toast.success('از پنل مدیریت خارج شدید')
  await router.replace('/backoffice/login')
}

async function handleResetDemoData() {
  resetting.value = true
  try {
    resetMockEnvironment()
    backofficeStore.hydrated = false
    authStore.hydrated = false
    await backofficeStore.hydrateSession()
    await Promise.all([cmsStore.fetchAll(true), menuStore.fetchMenu(true), authStore.hydrateSession()])
    toast.success('داده‌های آزمایشی به وضعیت اولیه بازنشانی شد')
    if (!backofficeStore.isAuthenticated) {
      await router.replace('/backoffice/login')
      return
    }
    await runBackofficeReload()
  } finally {
    resetting.value = false
  }
}

watch(
  () => [backofficeStore.hydrated, backofficeStore.isAuthenticated],
  async ([hydrated, authenticated]) => {
    if (!hydrated || authenticated) return
    if (route.path.startsWith('/backoffice') && route.path !== '/backoffice/login') {
      await router.replace('/backoffice/login')
    }
  }
)

const deliveryLabels: Record<DeliveryType, string> = {
  DELIVERY: 'ارسال پیک',
  PICKUP: 'تحویل حضوری',
}

async function printNewOrderReceipt(orderId: number, dailyNumber?: number | null) {
  try {
    const order = await backofficeApi.orders.getOrder(orderId)
    receiptStore.print({
      key: `order-${order.id}`,
      title: `سفارش تازه #${toPersianDigits(order.daily_number ?? order.id)}`,
      detail: `${deliveryLabels[order.delivery_type]} • ${toPersianDigits(order.delivery_recipient_phone)}`,
      figure: formatToman(order.total_amount),
      action: { label: 'مشاهده سفارش‌ها', target: 'orders' },
    })
  } catch {
    receiptStore.print({
      key: `order-${orderId}`,
      title: `سفارش تازه #${toPersianDigits(dailyNumber ?? orderId)}`,
      detail: 'سفارش تازه‌ای ثبت شد',
      action: { label: 'مشاهده سفارش‌ها', target: 'orders' },
    })
  }
}

onMounted(async () => {
  await Promise.all([backofficeStore.hydrateSession(), cmsStore.fetchAll()])
  if (!backofficeStore.isAuthenticated) {
    await router.replace('/backoffice/login')
    return
  }
  unsubscribeOrders = subscribeOrderStream(event => {
    if (!backofficeStore.isAuthenticated) return
    if (event.event_type === 'order.payment_verified') {
      void printNewOrderReceipt(event.order_id, event.daily_number)
    }
  })
})

onUnmounted(() => {
  unsubscribeOrders?.()
  unsubscribeOrders = null
})
</script>

<template>
  <div class="min-h-screen bg-[#F3F1ED] text-[#141414]">
    <div
      v-if="!backofficeStore.hydrated"
      class="min-h-screen bg-[#F3F1ED]"
      aria-busy="true"
      aria-label="در حال بررسی نشست مدیریت"
    >
      <div class="border-b border-[#262626] bg-[#141414] px-4 py-4 sm:px-6">
        <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-3">
            <SkeletonBlock dark class="h-11 w-11 rounded-2xl" />
            <div class="space-y-2">
              <SkeletonBlock dark class="h-4 w-40" />
              <SkeletonBlock dark class="h-3 w-32" />
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <SkeletonBlock v-for="n in 3" :key="n" dark variant="pill" class="h-8 w-24" />
          </div>
        </div>
        <div class="mx-auto mt-3 grid max-w-7xl grid-cols-2 gap-2 border-t border-white/10 px-0 pt-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <SkeletonBlock v-for="n in 10" :key="n" dark variant="pill" class="h-8 w-full" />
        </div>
      </div>

      <div class="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <div class="space-y-3">
          <SkeletonBlock class="h-8 w-64" />
          <SkeletonBlock class="h-4 w-96 max-w-full" />
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="n in 6" :key="n" class="space-y-3 rounded-3xl border border-[#E5E5E5] bg-white p-5">
            <SkeletonBlock variant="pill" class="h-4 w-24" />
            <SkeletonBlock class="h-5 w-3/4" />
            <SkeletonBlock class="h-3 w-full" />
            <SkeletonBlock class="h-3 w-4/5" />
          </div>
        </div>
      </div>
    </div>

    <div
      v-else-if="!backofficeStore.isAuthenticated"
      class="flex min-h-screen items-center justify-center bg-[#F3F1ED] p-6"
    >
      <div class="w-full max-w-sm rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center shadow-sm">
        <div class="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-[#FAF8F5] border-t-[#C81E1E]" />
        <p class="text-sm font-semibold text-[#525252]">در حال بازگشت به صفحه ورود...</p>
      </div>
    </div>

    <template v-else>
      <header class="no-print border-b border-[#262626] bg-[#141414] text-white">
        <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div class="flex items-center gap-3">
            <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#C81E1E] text-white">
              <ChefHat class="h-6 w-6" />
            </div>
            <div>
              <p class="text-base font-extrabold text-white">پنل مدیریت پیتزا پابلو</p>
              <p class="text-xs text-white/70">
                {{ backofficeStore.staff?.full_name || 'مدیر رستوران' }}
                <span dir="ltr" class="me-1.5 font-semibold text-[#F59E0B]">({{ toPersianDigits(backofficeStore.staff?.phone) }})</span>
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <span
              class="rounded-full px-3.5 py-1.5 text-xs font-bold"
              :class="cmsStore.isOpen ? 'bg-[#EDF7ED] text-[#1E5E22]' : 'bg-[#C81E1E] text-white'"
            >
              {{ cmsStore.isOpen ? 'رستوران باز است' : 'رستوران بسته است' }}
            </span>

            <button
              type="button"
              :disabled="resetting"
              class="touch-target inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60"
              @click="handleResetDemoData"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              <span>بازنشانی داده‌های آزمایشی</span>
            </button>

            <NuxtLink
              to="/"
              class="touch-target inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-[#F59E0B] transition-colors hover:bg-white/20"
            >
              <ExternalLink class="h-3.5 w-3.5" />
              <span>مشاهده فروشگاه</span>
            </NuxtLink>

            <button
              type="button"
              class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#C81E1E]/60 bg-[#C81E1E]/20 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C81E1E]"
              @click="handleLogout"
            >
              <LogOut class="h-3.5 w-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="منوی مدیریت"
          class="mx-auto grid max-w-7xl grid-cols-2 gap-x-2 gap-y-1.5 border-t border-white/10 px-4 py-2.5 sm:grid-cols-3 sm:px-6 lg:grid-cols-5"
        >
          <NuxtLink
            v-for="item in visibleNavItems"
            :key="item.to"
            :to="item.to"
            class="touch-target inline-flex min-w-0 items-center justify-center gap-2 rounded-full px-3 py-2 text-xs font-semibold transition-colors sm:px-4 sm:text-sm"
            :class="
              isActiveNav(item.to)
                ? 'bg-[#C81E1E] text-white'
                : 'text-white/75 hover:bg-white/10 hover:text-white'
            "
          >
            <img
              v-if="item.svg"
              :src="item.svg"
              alt=""
              width="16"
              height="16"
              aria-hidden="true"
              class="h-4 w-4 shrink-0 object-contain filter brightness-0 invert"
            />
            <component :is="item.icon" v-else-if="item.icon" class="h-4 w-4" />
            <span class="truncate">{{ item.label }}</span>
          </NuxtLink>
        </nav>
      </header>

      <main id="main-content" tabindex="-1" class="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 outline-none">
        <div class="no-print mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="text-2xl font-extrabold text-[#141414] sm:text-3xl">{{ title }}</h1>
            <p v-if="subtitle" class="mt-1 text-sm text-[#525252]">{{ subtitle }}</p>
          </div>
          <slot name="header-actions" />
        </div>
        <slot />
      </main>
    </template>
  </div>
</template>
