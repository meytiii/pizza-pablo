<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import {
  BarChart3,
  ChefHat,
  ExternalLink,
  Gift,
  KeyRound,
  LogOut,
  PieChart,
  Receipt,
  ScrollText,
  Settings,
  ShoppingBag,
  Tag,
  UserCog,
  Users,
  Wallet,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { backofficeApi, openOrderStream } from '~/api'
import { useBackofficeStore } from '~/stores/backoffice'
import { useCmsStore } from '~/stores/cms'
import { useReceiptStore } from '~/stores/receipt'
import GooeyLoader from '~/components/ui/GooeyLoader.vue'
import { DELIVERY_TYPE_LABELS } from '~/utils/orderLabels'
import type { StaffRole } from '~/types'

defineProps<{
  title: string
  subtitle?: string
}>()

const route = useRoute()
const router = useRouter()
const backofficeStore = useBackofficeStore()
const cmsStore = useCmsStore()
const receiptStore = useReceiptStore()
const { toPersianDigits, formatToman } = usePersian()

let unsubscribeOrders: (() => void) | null = null

const navItems: Array<{
  to: string
  label: string
  icon?: any
  svg?: string
  minRole?: StaffRole
}> = [
  { to: '/backoffice', label: 'POS زنده آشپزخانه', icon: ChefHat },
  { to: '/backoffice/pos', label: 'صندوق فروش', icon: Wallet, minRole: 'CASHIER' },
  { to: '/backoffice/orders', label: 'سفارش‌ها و عودت', icon: ShoppingBag, minRole: 'CASHIER' },
  { to: '/backoffice/catalog', label: 'کاتالوگ و موجودی', svg: '/svg/knife_fork.svg', minRole: 'CASHIER' },
  { to: '/backoffice/analytics', label: 'تحلیل فروش', icon: BarChart3, minRole: 'MANAGER' },
  { to: '/backoffice/finance', label: 'گزارش‌های مالی', icon: PieChart, minRole: 'MANAGER' },
  { to: '/backoffice/expenses', label: 'هزینه‌های روزانه', icon: Receipt, minRole: 'MANAGER' },
  { to: '/backoffice/customers', label: 'مشتریان (CRM)', icon: Users, minRole: 'CASHIER' },
  { to: '/backoffice/promo-codes', label: 'کدهای تخفیف', icon: Tag, minRole: 'MANAGER' },
  { to: '/backoffice/rewards', label: 'باشگاه جوایز', icon: Gift, minRole: 'MANAGER' },
  { to: '/backoffice/staff', label: 'کارمندان', icon: UserCog, minRole: 'MANAGER' },
  { to: '/backoffice/audit-logs', label: 'گزارش عملیات', icon: ScrollText, minRole: 'MANAGER' },
  { to: '/backoffice/cms', label: 'تنظیمات و CMS', icon: Settings, minRole: 'CASHIER' },
]

const STAFF_ROLE_RANK: Record<StaffRole, number> = {
  KITCHEN: 1,
  CASHIER: 2,
  MANAGER: 3,
}

const visibleNavItems = computed(() => {
  const role = backofficeStore.staff?.staff_role
  const currentRank = role ? STAFF_ROLE_RANK[role] : 0
  return navItems.filter(
    item => !item.minRole || currentRank >= STAFF_ROLE_RANK[item.minRole]
  )
})

function isActiveNav(path: string): boolean {
  if (path === '/backoffice') return route.path === '/backoffice'
  return route.path.startsWith(path)
}

function isProtectedBackofficePath(path: string): boolean {
  return path.startsWith('/backoffice') && path.replace(/\/+$/, '') !== '/backoffice/login'
}

async function redirectToLoginIfNeeded() {
  const currentPath = router.currentRoute.value.path
  if (isProtectedBackofficePath(currentPath)) {
    await router.replace('/backoffice/login')
  }
}

async function handleLogout() {
  await backofficeStore.logout()
  toast.success('از پنل مدیریت خارج شدید')
  await redirectToLoginIfNeeded()
}

const passwordDialogRef = ref<HTMLDialogElement | null>(null)
const savingPassword = ref(false)
const passwordError = ref('')
const passwordForm = reactive({
  current_password: '',
  new_password: '',
  confirm_password: '',
})

function openPasswordDialog() {
  passwordForm.current_password = ''
  passwordForm.new_password = ''
  passwordForm.confirm_password = ''
  passwordError.value = ''
  passwordDialogRef.value?.showModal()
}

function closePasswordDialog() {
  passwordDialogRef.value?.close()
}

async function submitPasswordChange() {
  passwordError.value = ''
  if (passwordForm.new_password.length < 8) {
    passwordError.value = 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.'
    return
  }
  if (passwordForm.new_password !== passwordForm.confirm_password) {
    passwordError.value = 'تکرار رمز عبور جدید مطابقت ندارد.'
    return
  }
  savingPassword.value = true
  try {
    await backofficeApi.auth.changePassword({
      current_password: passwordForm.current_password,
      new_password: passwordForm.new_password,
    })
    toast.success('رمز عبور به‌روزرسانی شد')
    closePasswordDialog()
  } catch (err) {
    passwordError.value = err instanceof Error ? err.message : 'تغییر رمز عبور ناموفق بود'
  } finally {
    savingPassword.value = false
  }
}

watch(
  () => [backofficeStore.hydrated, backofficeStore.isAuthenticated],
  async ([hydrated, authenticated]) => {
    if (!hydrated || authenticated) return
    await redirectToLoginIfNeeded()
  }
)

const deliveryLabels = DELIVERY_TYPE_LABELS

async function printNewOrderReceipt(orderId: number, dailyNumber?: number | null) {
  try {
    const order = await backofficeApi.orders.getOrder(orderId)
    receiptStore.print({
      key: `order-${order.id}`,
      title: `سفارش تازه #${toPersianDigits(order.daily_number ?? order.id)}`,
      detail: `${deliveryLabels[order.delivery_type]} • ${toPersianDigits(order.delivery_recipient_phone || order.customer_phone)}`,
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
    await redirectToLoginIfNeeded()
    return
  }
  unsubscribeOrders = openOrderStream('/api/v1/backoffice/orders/live/stream/', {
    onEvent: (payload) => {
      const event = payload as { event_type?: string; order_id?: number; daily_number?: number }
      if (!backofficeStore.isAuthenticated) return
      if (event.event_type === 'order.created_or_paid' && event.order_id) {
        void printNewOrderReceipt(event.order_id, event.daily_number)
      }
    },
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
      class="flex min-h-screen flex-col items-center justify-center gap-5 bg-[#F3F1ED] p-6"
      aria-busy="true"
      aria-label="در حال بررسی نشست مدیریت"
    >
      <GooeyLoader size="lg" />
      <p class="text-sm font-semibold text-[#525252]">در حال بررسی نشست مدیریت...</p>
    </div>

    <div
      v-else-if="!backofficeStore.isAuthenticated"
      class="flex min-h-screen items-center justify-center bg-[#F3F1ED] p-6"
    >
      <div class="w-full max-w-sm rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center shadow-sm">
        <GooeyLoader size="sm" class="mb-5" />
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

            <NuxtLink
              to="/"
              class="touch-target inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-[#F59E0B] transition-colors hover:bg-white/20"
            >
              <ExternalLink class="h-3.5 w-3.5" />
              <span>مشاهده فروشگاه</span>
            </NuxtLink>

            <button
              type="button"
              class="touch-target inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white/85 transition-colors hover:bg-white/20"
              @click="openPasswordDialog"
            >
              <KeyRound class="h-3.5 w-3.5" />
              <span>تغییر رمز</span>
            </button>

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
          class="mx-auto grid max-w-7xl grid-cols-2 gap-x-2 gap-y-1.5 border-t border-white/10 px-4 py-2.5 sm:grid-cols-3 sm:px-6 lg:grid-cols-6"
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

      <dialog
        ref="passwordDialogRef"
        closedby="any"
        aria-labelledby="password-dialog-title"
        class="modal-top-layer m-auto w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
      >
        <form class="space-y-4 p-6 sm:p-7" @submit.prevent="submitPasswordChange">
          <div>
            <h2 id="password-dialog-title" class="text-lg font-extrabold text-[#141414]">تغییر رمز عبور</h2>
            <p class="mt-1 text-xs text-[#525252]">پس از تغییر، نشست فعلی معتبر باقی می‌ماند.</p>
          </div>

          <div v-if="passwordError" role="alert" class="rounded-xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-3 text-xs font-semibold text-[#C81E1E]">
            {{ passwordError }}
          </div>

          <div>
            <label for="pwd-current" class="mb-1 block text-xs font-semibold">رمز عبور فعلی</label>
            <input
              id="pwd-current"
              v-model="passwordForm.current_password"
              type="password"
              autocomplete="current-password"
              required
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label for="pwd-new" class="mb-1 block text-xs font-semibold">رمز عبور جدید</label>
            <input
              id="pwd-new"
              v-model="passwordForm.new_password"
              type="password"
              autocomplete="new-password"
              required
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label for="pwd-confirm" class="mb-1 block text-xs font-semibold">تکرار رمز عبور جدید</label>
            <input
              id="pwd-confirm"
              v-model="passwordForm.confirm_password"
              type="password"
              autocomplete="new-password"
              required
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div class="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              class="touch-target rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 text-xs font-semibold text-[#525252]"
              @click="closePasswordDialog"
            >
              انصراف
            </button>
            <button
              type="submit"
              :disabled="savingPassword"
              class="touch-target rounded-full bg-[#C81E1E] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#991B1B] disabled:opacity-60"
            >
              {{ savingPassword ? 'در حال ذخیره...' : 'ذخیره رمز جدید' }}
            </button>
          </div>
        </form>
      </dialog>
    </template>
  </div>
</template>
