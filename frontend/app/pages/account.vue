<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import {
  Award,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  Crown,
  Gift,
  Heart,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Receipt,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import { storefrontApi } from '~/services/api'
import { MockApiError } from '~/services/mockDatabase'
import { useAuthStore } from '~/stores/auth'
import { useBackofficeStore } from '~/stores/backoffice'
import { useCmsStore } from '~/stores/cms'
import { useFavoritesStore } from '~/stores/favorites'
import { useNotificationsStore } from '~/stores/notifications'
import type {
  CustomerAddress,
  CustomerAddressPayload,
  CustomerNotification,
  CustomerRewardStorefront,
  RewardState,
} from '~/types'
import {
  JALALI_MONTH_NAMES,
  getJalaliMonthDays,
  getTodayJalali,
  isoToJalali,
  jalaliToIso,
} from '~/utils/jalali'
import ProductCard from '~/components/ProductCard.vue'
import OrderCardSkeleton from '~/components/skeletons/OrderCardSkeleton.vue'

type AccountTab = 'profile' | 'rewards' | 'favorites' | 'notifications'

const route = useRoute()
const authStore = useAuthStore()
const backofficeStore = useBackofficeStore()
const cmsStore = useCmsStore()
const favoritesStore = useFavoritesStore()
const notificationsStore = useNotificationsStore()
const { formatDateTime, formatToman, toEnglishDigits, toPersianDigits } = usePersian()
const isStaffOrAdmin = computed(
  () => Boolean(authStore.user?.is_staff || authStore.isSuperuser || backofficeStore.isAuthenticated)
)

const todayIso = computed(() => new Date().toISOString().slice(0, 10))

const resolveTab = (raw: unknown): AccountTab => {
  if (raw === 'rewards' || raw === 'favorites' || raw === 'notifications' || raw === 'profile') {
    return raw
  }
  return 'profile'
}

const activeTab = ref<AccountTab>(resolveTab(route.query.tab))

watch(
  () => route.query.tab,
  (val) => {
    activeTab.value = resolveTab(val)
  }
)

const switchTab = async (tab: AccountTab) => {
  activeTab.value = tab
  await navigateTo({ query: { ...route.query, tab } }, { replace: true })
  if (!authStore.isAuthenticated) return
  if (tab === 'rewards' && rewards.value.length === 0 && !rewardsLoading.value) {
    await loadRewards()
  } else if (tab === 'favorites') {
    await favoritesStore.fetchFavorites()
  } else if (tab === 'notifications') {
    await notificationsStore.fetchNotifications({ reset: true })
  }
}

const profileForm = reactive({
  full_name: '',
  birth_date: '',
})
const jalaliBirth = reactive({
  jy: '',
  jm: '',
  jd: '',
})
const savingProfile = ref(false)
const profileError = ref('')
const profileFieldErrors = reactive({
  full_name: '',
  birth_date: '',
})

const todayJalali = computed(() => getTodayJalali())
const jalaliYearOptions = computed(() => {
  const currentYear = todayJalali.value.jy
  const years: number[] = []
  for (let y = currentYear; y >= currentYear - 100; y--) {
    years.push(y)
  }
  return years
})
const jalaliMaxDays = computed(() => {
  const monthNum = Number(jalaliBirth.jm)
  if (!monthNum) return 31
  const yearNum = Number(jalaliBirth.jy) || todayJalali.value.jy
  return getJalaliMonthDays(yearNum, monthNum)
})
const jalaliDayOptions = computed(() => {
  const days: number[] = []
  for (let d = 1; d <= jalaliMaxDays.value; d++) {
    days.push(d)
  }
  return days
})
const hasAnyJalaliBirthPart = computed(() => Boolean(jalaliBirth.jy || jalaliBirth.jm || jalaliBirth.jd))

const updateBirthDateFromJalali = () => {
  profileFieldErrors.birth_date = ''
  if (jalaliBirth.jd && Number(jalaliBirth.jd) > jalaliMaxDays.value) {
    jalaliBirth.jd = String(jalaliMaxDays.value)
  }
  if (jalaliBirth.jy && jalaliBirth.jm && jalaliBirth.jd) {
    profileForm.birth_date = jalaliToIso(
      Number(jalaliBirth.jy),
      Number(jalaliBirth.jm),
      Number(jalaliBirth.jd)
    )
  } else {
    profileForm.birth_date = ''
  }
}

const clearJalaliBirthDate = () => {
  jalaliBirth.jy = ''
  jalaliBirth.jm = ''
  jalaliBirth.jd = ''
  profileForm.birth_date = ''
  profileFieldErrors.birth_date = ''
}

const syncProfileForm = () => {
  profileForm.full_name = authStore.user?.full_name || ''
  profileForm.birth_date = authStore.user?.birth_date || ''
  const parsed = isoToJalali(authStore.user?.birth_date)
  jalaliBirth.jy = parsed ? String(parsed.jy) : ''
  jalaliBirth.jm = parsed ? String(parsed.jm) : ''
  jalaliBirth.jd = parsed ? String(parsed.jd) : ''
  profileError.value = ''
  profileFieldErrors.full_name = ''
  profileFieldErrors.birth_date = ''
}

watch(
  () => authStore.user,
  () => syncProfileForm(),
  { immediate: true }
)

const handleSaveProfile = async () => {
  profileError.value = ''
  profileFieldErrors.full_name = ''
  profileFieldErrors.birth_date = ''

  if (!profileForm.full_name.trim()) {
    profileFieldErrors.full_name = 'نام و نام خانوادگی نمی‌تواند خالی باشد.'
    return
  }
  if (hasAnyJalaliBirthPart.value && !(jalaliBirth.jy && jalaliBirth.jm && jalaliBirth.jd)) {
    profileFieldErrors.birth_date = 'لطفاً روز، ماه و سال تولد را کامل انتخاب کنید.'
    return
  }
  if (profileForm.birth_date && profileForm.birth_date > todayIso.value) {
    profileFieldErrors.birth_date = 'تاریخ تولد نمی‌تواند در آینده باشد.'
    return
  }

  savingProfile.value = true
  try {
    await authStore.updateProfile({
      full_name: profileForm.full_name.trim(),
      birth_date: profileForm.birth_date ? profileForm.birth_date : null,
    })
    toast.success('مشخصات حساب کاربری ذخیره شد')
  } catch (err: unknown) {
    if (err instanceof MockApiError) {
      profileError.value = err.message
      const details = err.envelope.error.details as Record<string, string> | null
      if (details?.full_name) profileFieldErrors.full_name = String(details.full_name)
      if (details?.birth_date) profileFieldErrors.birth_date = String(details.birth_date)
    } else {
      profileError.value = err instanceof Error ? err.message : 'ذخیره اطلاعات ناموفق بود.'
    }
  } finally {
    savingProfile.value = false
  }
}

const paidOrdersCount = ref(0)

const loadPaidOrderProgress = async () => {
  if (!authStore.isAuthenticated) {
    paidOrdersCount.value = 0
    return
  }
  try {
    const ordersRes = await storefrontApi.orders.listOrders(100)
    paidOrdersCount.value = ordersRes.results.filter(
      o => o.payment_status === 'PAID' || o.payment_status === 'AWAITING_REFUND'
    ).length
  } catch {
    paidOrdersCount.value = 0
  }
}

const subscriptionProgressPercent = computed(() => {
  const min = cmsStore.subscriptionMinOrders
  if (min <= 0) return 0
  return Math.min(100, Math.round((paidOrdersCount.value / min) * 100))
})

const rewards = ref<CustomerRewardStorefront[]>([])
const rewardsFilter = ref<'available' | 'all'>('available')
const rewardsLoading = ref(false)
const rewardsError = ref('')

const loadRewards = async () => {
  if (!authStore.isAuthenticated) {
    rewards.value = []
    return
  }
  rewardsLoading.value = true
  rewardsError.value = ''
  try {
    rewards.value = await storefrontApi.rewards.list(rewardsFilter.value)
  } catch (err: unknown) {
    rewardsError.value = err instanceof Error ? err.message : 'خطا در دریافت جوایز'
  } finally {
    rewardsLoading.value = false
  }
}

watch(rewardsFilter, () => {
  if (authStore.isAuthenticated) {
    void loadRewards()
  }
})

const rewardStateMeta = (state: RewardState) => {
  switch (state) {
    case 'AVAILABLE':
      return { label: 'قابل استفاده', cls: 'bg-[var(--color-success-bg)] text-[var(--color-success)]' }
    case 'NOT_STARTED':
      return { label: 'به‌زودی', cls: 'bg-[var(--color-surface-soft)] text-[var(--color-text-secondary)]' }
    case 'EXPIRED':
      return { label: 'منقضی‌شده', cls: 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]' }
    case 'USED':
      return { label: 'استفاده‌شده', cls: 'bg-[var(--color-surface-soft)] text-[var(--color-text-muted)]' }
    case 'INACTIVE':
      return { label: 'لغوشده', cls: 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]' }
  }
}

const rewardSummaryText = (r: CustomerRewardStorefront) => {
  if (r.reward_type === 'FREE_DELIVERY') return 'ارسال رایگان سفارش'
  if (r.reward_type === 'PERCENTAGE_DISCOUNT') {
    return `${toPersianDigits(r.discount_value)}٪ تخفیف${r.max_discount_amount ? ` (تا ${formatToman(r.max_discount_amount)})` : ''}`
  }
  if (r.reward_type === 'FIXED_DISCOUNT') return `${formatToman(r.discount_value)} تخفیف`
  if (r.reward_type === 'PRODUCT_DISCOUNT') {
    const disc = r.discount_type === 'PERCENTAGE'
      ? `${toPersianDigits(r.discount_value)}٪`
      : formatToman(r.discount_value)
    return `${disc} تخفیف روی ${r.target_product_name || 'محصول منتخب'}`
  }
  return `${toPersianDigits(r.free_quantity)} عدد ${r.target_product_name || 'محصول هدیه'} رایگان`
}

const handleNotificationRowClick = async (item: CustomerNotification) => {
  if (!item.is_read) {
    await notificationsStore.markRead(item.id)
  }
  if (item.order_id !== null) {
    await navigateTo(`/orders/${item.order_id}`)
  }
}

const addressDialogRef = ref<HTMLDialogElement | null>(null)
useDialogLightDismiss(addressDialogRef, () => {
  closeAddressDialog()
})

const editingAddressId = ref<number | null>(null)
const savingAddress = ref(false)
const formError = ref('')
const touched = reactive({
  address_text: false,
  recipient_phone: false,
})

const form = reactive<CustomerAddressPayload>({
  title: '',
  recipient_name: '',
  recipient_phone: '',
  address_text: '',
  is_out_of_zone: false,
  is_default: false,
  replace_address_id: undefined,
})

function resetAddressDialog() {
  editingAddressId.value = null
  form.title = ''
  form.recipient_name = ''
  form.recipient_phone = ''
  form.address_text = ''
  form.is_out_of_zone = false
  form.is_default = false
  form.replace_address_id = undefined
  formError.value = ''
  touched.address_text = false
  touched.recipient_phone = false
}

function openCreateDialog() {
  resetAddressDialog()
  if (authStore.user) {
    form.recipient_name = authStore.user.full_name || ''
    form.recipient_phone = authStore.user.phone || ''
  }
  form.is_default = authStore.addresses.length === 0
  if (authStore.isAddressLimitReached) {
    const fallback = authStore.addresses.find(a => !a.is_default) ?? authStore.addresses[0]
    form.replace_address_id = fallback ? fallback.id : undefined
  }
  addressDialogRef.value?.showModal()
}

function openEditDialog(addr: CustomerAddress) {
  resetAddressDialog()
  editingAddressId.value = addr.id
  form.title = addr.title
  form.recipient_name = addr.recipient_name
  form.recipient_phone = addr.recipient_phone
  form.address_text = addr.address_text
  form.is_out_of_zone = addr.is_out_of_zone
  form.is_default = addr.is_default
  addressDialogRef.value?.showModal()
}

async function closeAddressDialog() {
  await closeDialogSmoothly(addressDialogRef.value)
  resetAddressDialog()
}

const addressTextError = computed(() => {
  if (!touched.address_text) return ''
  return form.address_text.trim().length < 5 ? 'لطفاً نشانی دقیق پستی را وارد کنید.' : ''
})

async function handleSaveAddress() {
  touched.address_text = true
  touched.recipient_phone = true
  formError.value = ''

  if (form.address_text.trim().length < 5) {
    formError.value = 'نشانی پستی باید حداقل ۵ کاراکتر باشد.'
    return
  }

  if (
    editingAddressId.value === null &&
    authStore.isAddressLimitReached &&
    !form.replace_address_id
  ) {
    formError.value = 'به سقف ۴ نشانی رسیده‌اید؛ لطفاً یکی از نشانی‌ها را برای جایگزینی انتخاب کنید.'
    return
  }

  savingAddress.value = true
  try {
    const payload: CustomerAddressPayload = {
      title: form.title?.trim() || 'منزل',
      recipient_name: form.recipient_name?.trim() || undefined,
      recipient_phone: toEnglishDigits(form.recipient_phone?.trim()) || undefined,
      address_text: form.address_text.trim(),
      is_out_of_zone: Boolean(form.is_out_of_zone),
      is_default: Boolean(form.is_default),
      ...(editingAddressId.value === null && form.replace_address_id
        ? { replace_address_id: form.replace_address_id }
        : {}),
    }

    if (editingAddressId.value !== null) {
      await authStore.updateAddress(editingAddressId.value, payload)
      toast.success('نشانی با موفقیت ویرایش شد')
    } else {
      await authStore.addAddress(payload)
      toast.success('نشانی جدید ثبت شد')
    }
    await closeAddressDialog()
  } catch (err) {
    formError.value = err instanceof Error ? err.message : 'ذخیره نشانی ناموفق بود.'
  } finally {
    savingAddress.value = false
  }
}

async function handleSetDefault(addr: CustomerAddress) {
  try {
    await authStore.setDefaultAddress(addr.id)
    toast.success('نشانی پیش‌فرض به‌روزرسانی شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در تغییر نشانی پیش‌فرض')
  }
}

async function handleDeleteAddress(addr: CustomerAddress) {
  try {
    await authStore.removeAddress(addr.id)
    toast.success('نشانی حذف شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در حذف نشانی')
  }
}

async function handleLogout() {
  await authStore.logout()
  toast.success('از حساب کاربری خارج شدید')
}

async function loadAuthenticatedData() {
  if (!authStore.isAuthenticated) return
  await Promise.all([
    authStore.refreshMe(),
    authStore.fetchAddresses(),
    loadPaidOrderProgress(),
    loadRewards(),
    favoritesStore.fetchFavorites(true),
    notificationsStore.fetchNotifications({ reset: true }),
  ])
}

watch(
  () => authStore.isAuthenticated,
  (loggedIn) => {
    if (loggedIn) {
      void loadAuthenticatedData()
    } else {
      rewards.value = []
      paidOrdersCount.value = 0
    }
  }
)

onMounted(async () => {
  await Promise.all([cmsStore.fetchAll(), authStore.hydrateSession(), backofficeStore.hydrateSession()])
  if (authStore.isAuthenticated) {
    await loadAuthenticatedData()
  }
})

useHead({
  title: 'حساب کاربری و نشانی‌ها | پیتزا پابلو',
})
</script>

<template>
  <main class="min-h-screen bg-[#F3F1ED] py-10 sm:py-14">
    <div class="container mx-auto max-w-5xl px-4">
      <header class="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-extrabold text-[#141414] sm:text-3xl">حساب کاربری و دفترچه نشانی</h1>
          <p class="mt-1 text-sm text-[#525252]">مدیریت اطلاعات حساب و نشانی‌های ارسال غذا</p>
        </div>
        <NuxtLink
          v-if="authStore.isAuthenticated"
          to="/orders"
          class="touch-target inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 text-sm font-semibold text-[#C81E1E] transition-colors hover:bg-[#FAF8F5]"
        >
          <Receipt class="h-4 w-4" />
          <span>سفارش‌های من</span>
        </NuxtLink>
      </header>

      <section
        v-if="!authStore.isAuthenticated"
        class="mx-auto max-w-lg rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center shadow-sm"
      >
        <div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF8F5] text-[#C81E1E]">
          <User class="h-7 w-7" />
        </div>
        <h2 class="text-xl font-bold text-[#141414]">برای دسترسی وارد شوید</h2>
        <p class="mt-2 text-sm text-[#525252]">
          با ورود از طریق شماره موبایل و کد یک‌بارمصرف، می‌توانید نشانی‌های خود را مدیریت کنید و سفارش‌ها را پیگیری نمایید.
        </p>
        <button
          type="button"
          class="touch-target mt-6 inline-flex items-center justify-center rounded-full bg-[#C81E1E] px-8 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#991B1B]"
          @click="authStore.openAuthModal()"
        >
          ورود با شماره موبایل
        </button>
      </section>

      <div v-else class="space-y-6">
        <section
          v-if="authStore.user?.is_blocked"
          role="alert"
          class="rounded-2xl border border-[#C81E1E]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#C81E1E]"
        >
          حساب کاربری شما موقتاً محدود شده است و امکان ثبت سفارش جدید وجود ندارد. لطفاً با پشتیبانی رستوران تماس بگیرید.
        </section>

        <nav
          aria-label="بخش‌های حساب کاربری"
          class="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E5E5E5] bg-white p-2 shadow-xs"
        >
          <button
            type="button"
            @click="switchTab('profile')"
            class="touch-target inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              activeTab === 'profile'
                ? 'bg-[#C81E1E] text-white'
                : 'text-[#525252] hover:bg-[#FAF8F5] hover:text-[#141414]'
            "
          >
            <User class="h-4 w-4" aria-hidden="true" />
            <span>مشخصات و نشانی‌ها</span>
          </button>

          <button
            type="button"
            @click="switchTab('rewards')"
            class="touch-target inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              activeTab === 'rewards'
                ? 'bg-[#C81E1E] text-white'
                : 'text-[#525252] hover:bg-[#FAF8F5] hover:text-[#141414]'
            "
          >
            <Gift class="h-4 w-4" aria-hidden="true" />
            <span>جوایز و اشتراک</span>
            <span
              v-if="rewards.filter(r => r.state === 'AVAILABLE').length > 0"
              class="rounded-full px-2 py-0.5 text-[11px]"
              :class="activeTab === 'rewards' ? 'bg-white/20 text-white' : 'bg-[#FEF2F2] text-[#C81E1E]'"
            >
              {{ toPersianDigits(rewards.filter(r => r.state === 'AVAILABLE').length) }}
            </span>
          </button>

          <button
            type="button"
            @click="switchTab('favorites')"
            class="touch-target inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              activeTab === 'favorites'
                ? 'bg-[#C81E1E] text-white'
                : 'text-[#525252] hover:bg-[#FAF8F5] hover:text-[#141414]'
            "
          >
            <Heart class="h-4 w-4" aria-hidden="true" />
            <span>علاقه‌مندی‌ها</span>
            <span
              v-if="favoritesStore.items.length > 0"
              class="rounded-full px-2 py-0.5 text-[11px]"
              :class="activeTab === 'favorites' ? 'bg-white/20 text-white' : 'bg-[#FAF8F5] text-[#525252]'"
            >
              {{ toPersianDigits(favoritesStore.items.length) }}
            </span>
          </button>

          <button
            type="button"
            @click="switchTab('notifications')"
            class="touch-target inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              activeTab === 'notifications'
                ? 'bg-[#C81E1E] text-white'
                : 'text-[#525252] hover:bg-[#FAF8F5] hover:text-[#141414]'
            "
          >
            <Bell class="h-4 w-4" aria-hidden="true" />
            <span>اعلان‌ها</span>
            <span
              v-if="notificationsStore.unreadCount > 0"
              class="rounded-full px-2 py-0.5 text-[11px]"
              :class="activeTab === 'notifications' ? 'bg-white/20 text-white' : 'bg-[#FEF2F2] text-[#C81E1E]'"
            >
              {{ toPersianDigits(notificationsStore.unreadCount) }}
            </span>
          </button>
        </nav>

        <template v-if="activeTab === 'profile'">
          <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section class="lg:col-span-7 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm sm:p-8 space-y-6">
              <div class="flex flex-wrap items-center justify-between gap-4 border-b border-[#F3F1ED] pb-5">
                <div class="flex items-center gap-4">
                  <div class="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF8F5] text-[#C81E1E]">
                    <User class="h-7 w-7" />
                  </div>
                  <div>
                    <h2 class="text-lg font-bold text-[#141414]">
                      {{ authStore.user?.full_name || 'مشتری پیتزا پابلو' }}
                    </h2>
                    <p dir="ltr" class="mt-0.5 text-sm font-semibold text-[#525252]">
                      {{ toPersianDigits(authStore.user?.phone) }}
                    </p>
                    <p v-if="authStore.user?.date_joined" class="mt-1 text-xs text-[#737373]">
                      عضویت از {{ formatDateTime(authStore.user.date_joined) }}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  class="touch-target inline-flex items-center gap-2 rounded-full border border-[#C81E1E]/25 bg-[#FEF2F2] px-5 py-2.5 text-sm font-semibold text-[#C81E1E] transition-colors hover:bg-[#C81E1E] hover:text-white active:scale-[0.97]"
                  @click="handleLogout"
                >
                  <LogOut class="h-4 w-4" />
                  <span>خروج از حساب</span>
                </button>
              </div>

              <div
                v-if="isStaffOrAdmin"
                class="flex flex-wrap items-center gap-3 border-b border-[#F3F1ED] pb-5"
              >
                <NuxtLink
                  to="/backoffice"
                  class="touch-target inline-flex items-center gap-2 rounded-full bg-[#141414] px-5 py-2.5 text-sm font-bold text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#262626] active:scale-[0.97]"
                >
                  <ShieldCheck class="h-4 w-4 text-[#F59E0B]" />
                  <span>ورود به پنل مدیریت</span>
                </NuxtLink>
              </div>

              <form class="space-y-4" @submit.prevent="handleSaveProfile">
                <h3 class="text-sm font-bold text-[#141414]">ویرایش اطلاعات فردی</h3>

                <p
                  v-if="profileError"
                  role="alert"
                  class="rounded-xl border border-[#C81E1E]/25 bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#C81E1E]"
                >
                  {{ profileError }}
                </p>

                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label for="profile-full-name" class="mb-1.5 block text-xs font-semibold text-[#141414]">
                      نام و نام خانوادگی
                    </label>
                    <input
                      id="profile-full-name"
                      v-model="profileForm.full_name"
                      type="text"
                      autocomplete="name"
                      placeholder="نام کامل شما"
                      class="w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none"
                      :class="profileFieldErrors.full_name ? 'border-[#C81E1E]' : 'border-[#D4D4D4] focus:border-[#C81E1E]'"
                    />
                    <p v-if="profileFieldErrors.full_name" class="mt-1 text-xs text-[#C81E1E]">
                      {{ profileFieldErrors.full_name }}
                    </p>
                  </div>

                  <div>
                    <div class="mb-1.5 flex items-center justify-between gap-2">
                      <label for="profile-birth-day" class="flex items-center gap-1.5 text-xs font-semibold text-[#141414]">
                        <Calendar class="h-3.5 w-3.5 text-[#737373]" aria-hidden="true" />
                        <span>تاریخ تولد (هجری شمسی)</span>
                      </label>
                      <button
                        v-if="hasAnyJalaliBirthPart"
                        type="button"
                        class="text-[11px] font-medium text-[#737373] transition-colors hover:text-[#C81E1E]"
                        @click="clearJalaliBirthDate"
                      >
                        پاک کردن
                      </button>
                    </div>
                    <div class="grid grid-cols-3 gap-2">
                      <select
                        id="profile-birth-day"
                        v-model="jalaliBirth.jd"
                        aria-label="روز تولد"
                        class="w-full rounded-xl border bg-white px-2.5 py-2.5 text-sm text-[#141414] focus:outline-none"
                        :class="profileFieldErrors.birth_date ? 'border-[#C81E1E]' : 'border-[#D4D4D4] focus:border-[#C81E1E]'"
                        @change="updateBirthDateFromJalali"
                      >
                        <option value="">روز</option>
                        <option v-for="day in jalaliDayOptions" :key="day" :value="String(day)">
                          {{ toPersianDigits(day) }}
                        </option>
                      </select>
                      <select
                        id="profile-birth-month"
                        v-model="jalaliBirth.jm"
                        aria-label="ماه تولد"
                        class="w-full rounded-xl border bg-white px-2.5 py-2.5 text-sm text-[#141414] focus:outline-none"
                        :class="profileFieldErrors.birth_date ? 'border-[#C81E1E]' : 'border-[#D4D4D4] focus:border-[#C81E1E]'"
                        @change="updateBirthDateFromJalali"
                      >
                        <option value="">ماه</option>
                        <option
                          v-for="(monthName, index) in JALALI_MONTH_NAMES"
                          :key="monthName"
                          :value="String(index + 1)"
                        >
                          {{ monthName }}
                        </option>
                      </select>
                      <select
                        id="profile-birth-year"
                        v-model="jalaliBirth.jy"
                        aria-label="سال تولد"
                        class="w-full rounded-xl border bg-white px-2.5 py-2.5 text-sm text-[#141414] focus:outline-none"
                        :class="profileFieldErrors.birth_date ? 'border-[#C81E1E]' : 'border-[#D4D4D4] focus:border-[#C81E1E]'"
                        @change="updateBirthDateFromJalali"
                      >
                        <option value="">سال</option>
                        <option v-for="year in jalaliYearOptions" :key="year" :value="String(year)">
                          {{ toPersianDigits(year) }}
                        </option>
                      </select>
                    </div>
                    <p v-if="profileFieldErrors.birth_date" class="mt-1 text-xs text-[#C81E1E]">
                      {{ profileFieldErrors.birth_date }}
                    </p>
                  </div>
                </div>

                <div class="flex items-center justify-between gap-3 pt-1">
                  <span class="text-xs text-[#737373]">
                    شماره موبایل ثابت حساب: <bdi>{{ toPersianDigits(authStore.user?.phone) }}</bdi>
                  </span>
                  <button
                    type="submit"
                    :disabled="savingProfile"
                    class="touch-target inline-flex items-center gap-2 rounded-full bg-[#141414] px-6 py-2.5 text-xs sm:text-sm font-bold text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#C81E1E] active:scale-[0.97] disabled:opacity-50"
                  >
                    <Check class="h-4 w-4" aria-hidden="true" />
                    <span>{{ savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات' }}</span>
                  </button>
                </div>
              </form>
            </section>

            <section class="lg:col-span-5 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm sm:p-8 flex flex-col justify-between gap-5">
              <div class="space-y-4">
                <div class="flex items-center justify-between gap-3">
                  <div class="flex items-center gap-2.5">
                    <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFFBEB] text-[#D97706]">
                      <Crown class="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 class="text-base font-bold text-[#141414]">کد اشتراک VIP مشتریان</h2>
                      <p class="text-xs text-[#737373]">مزایا و تشویقی‌های ویژه وفاداری</p>
                    </div>
                  </div>
                </div>

                <div
                  v-if="authStore.user?.subscription_code"
                  class="rounded-2xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-5 space-y-2"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-semibold text-[#92400E]">کد اشتراک فعال شما</span>
                    <span class="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#15803D]">
                      <Sparkles class="h-3 w-3" aria-hidden="true" />
                      <span>عضو VIP</span>
                    </span>
                  </div>
                  <p dir="ltr" class="text-2xl font-black tracking-wider text-[#141414]">
                    {{ authStore.user.subscription_code }}
                  </p>
                  <p v-if="authStore.user.subscription_issued_at" class="text-xs text-[#92400E]">
                    تاریخ صدور: {{ formatDateTime(authStore.user.subscription_issued_at) }}
                  </p>
                </div>

                <div
                  v-else-if="cmsStore.subscriptionMinOrders > 0"
                  class="rounded-2xl border border-[#E5E5E5] bg-[#FAF8F5] p-5 space-y-3"
                >
                  <div class="flex items-center justify-between text-xs font-bold text-[#141414]">
                    <span>پیشرفت دریافت کد اشتراک</span>
                    <span class="text-[#C81E1E]">
                      {{ toPersianDigits(paidOrdersCount) }} از {{ toPersianDigits(cmsStore.subscriptionMinOrders) }} سفارش
                    </span>
                  </div>
                  <div class="h-2.5 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                    <div
                      class="h-full rounded-full bg-[#C81E1E] transition-[width] duration-300 ease-[var(--ease-out)]"
                      :style="{ width: `${subscriptionProgressPercent}%` }"
                    />
                  </div>
                  <p class="text-xs leading-relaxed text-[#525252]">
                    پس از تکمیل {{ toPersianDigits(cmsStore.subscriptionMinOrders) }} سفارش پرداخت‌شده، کد اشتراک VIP به‌صورت خودکار برای حساب شما صادر می‌شود.
                  </p>
                </div>

                <div
                  v-else
                  class="rounded-2xl border border-[#E5E5E5] bg-[#FAF8F5] p-5 text-xs leading-relaxed text-[#525252]"
                >
                  در حال حاضر کدهای اشتراک VIP توسط مدیریت باشگاه مشتریان پیتزا پابلو صادر می‌شوند.
                </div>
              </div>

              <button
                type="button"
                @click="switchTab('rewards')"
                class="touch-target flex w-full items-center justify-between rounded-2xl border border-[#E5E5E5] bg-[#FAF8F5] px-4 py-3 text-xs font-bold text-[#141414] transition-colors hover:border-[#C81E1E] hover:text-[#C81E1E] active:scale-[0.97]"
              >
                <span class="flex items-center gap-2">
                  <Award class="h-4 w-4 text-[#C81E1E]" aria-hidden="true" />
                  <span>مشاهده جوایز و تشویقی‌های من</span>
                </span>
                <span>{{ toPersianDigits(rewards.filter(r => r.state === 'AVAILABLE').length) }} جایزه فعال</span>
              </button>
            </section>
          </div>

        <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm sm:p-8">
          <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-xl font-bold text-[#141414]">
                نشانی‌های ثبت‌شده
                <span class="me-2 rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-bold text-[#C81E1E]">
                  {{ toPersianDigits(authStore.addresses.length) }} از ۴
                </span>
              </h2>
              <p class="mt-1 text-xs text-[#525252]">
                هزینه ارسال داخل محدوده {{ formatToman(cmsStore.inZoneFee) }} و خارج از محدوده {{ formatToman(cmsStore.outZoneFee) }} است.
              </p>
            </div>
            <button
              type="button"
              class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-5 py-2.5 text-sm font-bold text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#991B1B] active:scale-[0.97]"
              @click="openCreateDialog"
            >
              <Plus class="h-4 w-4" />
              <span>{{ authStore.isAddressLimitReached ? 'افزودن و جایگزینی نشانی' : 'افزودن نشانی جدید' }}</span>
            </button>
          </div>

          <OrderCardSkeleton v-if="authStore.loadingAddresses" :count="2" />

          <div
            v-else-if="authStore.addresses.length === 0"
            class="rounded-2xl border border-dashed border-[#E5E5E5] bg-[#F3F1ED] p-8 text-center"
          >
            <MapPin class="mx-auto mb-3 h-9 w-9 text-[#525252]" />
            <p class="text-sm font-semibold text-[#141414]">هنوز نشانی ذخیره شده‌ای ندارید</p>
            <p class="mt-1 text-xs text-[#525252]">برای سفارش‌های تحویل در محل، نشانی خود را اضافه کنید.</p>
          </div>

          <div v-else class="grid gap-4 sm:grid-cols-2">
            <article
              v-for="addr in authStore.addresses"
              :key="addr.id"
              class="flex flex-col justify-between rounded-2xl border p-5 transition-colors"
              :class="addr.is_default ? 'border-[#C81E1E] bg-[#F3F1ED]' : 'border-[#E5E5E5] bg-white'"
            >
              <div>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="text-base font-bold text-[#141414]">{{ addr.title || 'نشانی' }}</h3>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span
                      v-if="addr.is_default"
                      class="rounded-full bg-[#EDF7ED] px-2.5 py-0.5 text-xs font-bold text-[#1E5E22]"
                    >
                      پیش‌فرض
                    </span>
                    <span
                      class="rounded-full px-2.5 py-0.5 text-xs font-bold"
                      :class="
                        addr.is_out_of_zone
                          ? 'bg-[#FFF7ED] text-[#C2410C]'
                          : 'bg-[#FFFBEB] text-[#B45309]'
                      "
                    >
                      {{ addr.is_out_of_zone ? 'خارج از محدوده' : 'داخل محدوده' }}
                    </span>
                  </div>
                </div>
                <p class="mt-3 text-sm leading-6 text-[#141414]">
                  {{ addr.address_text }}
                </p>
                <p class="mt-2 text-xs text-[#525252]">
                  تحویل‌گیرنده: {{ addr.recipient_name || 'مشتری' }}
                  <span v-if="addr.recipient_phone" dir="ltr" class="me-2 font-semibold">
                    ({{ toPersianDigits(addr.recipient_phone) }})
                  </span>
                </p>
              </div>

              <div class="mt-5 flex flex-wrap items-center gap-2 border-t border-[#E5E5E5] pt-4">
                <button
                  v-if="!addr.is_default"
                  type="button"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#C81E1E] hover:bg-[#FAF8F5]"
                  @click="handleSetDefault(addr)"
                >
                  <Check class="h-3.5 w-3.5" />
                  <span>پیش‌فرض شود</span>
                </button>
                <button
                  type="button"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#FAF8F5]"
                  @click="openEditDialog(addr)"
                >
                  <Pencil class="h-3.5 w-3.5" />
                  <span>ویرایش</span>
                </button>
                <button
                  type="button"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#C81E1E]/20 bg-[#FEF2F2] px-3.5 py-1.5 text-xs font-semibold text-[#C81E1E] hover:bg-[#C81E1E] hover:text-white"
                  @click="handleDeleteAddress(addr)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            </article>
          </div>
        </section>
        </template>

        <section
          v-else-if="activeTab === 'rewards'"
          class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm sm:p-8 space-y-6"
        >
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="text-xl font-bold text-[#141414]">جوایز و تشویقی‌های من</h2>
              <p class="mt-1 text-xs text-[#525252]">
                می‌توانید جوایز فعال را هنگام تسویه‌حساب در سبد خرید اعمال کنید.
              </p>
            </div>
            <div class="flex items-center gap-2 rounded-xl bg-[#FAF8F5] p-1 border border-[#E5E5E5]">
              <button
                type="button"
                @click="rewardsFilter = 'available'"
                class="touch-target rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors"
                :class="rewardsFilter === 'available' ? 'bg-[#C81E1E] text-white' : 'text-[#525252] hover:text-[#141414]'"
              >
                قابل استفاده
              </button>
              <button
                type="button"
                @click="rewardsFilter = 'all'"
                class="touch-target rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors"
                :class="rewardsFilter === 'all' ? 'bg-[#C81E1E] text-white' : 'text-[#525252] hover:text-[#141414]'"
              >
                همه جوایز
              </button>
            </div>
          </div>

          <OrderCardSkeleton v-if="rewardsLoading" :count="2" />

          <div
            v-else-if="rewardsError"
            role="alert"
            class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-6 text-center space-y-3"
          >
            <p class="text-sm font-semibold text-[#C81E1E]">{{ rewardsError }}</p>
            <button
              type="button"
              @click="loadRewards"
              class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-xs font-bold text-white"
            >
              تلاش مجدد
            </button>
          </div>

          <div
            v-else-if="rewards.length === 0"
            class="rounded-2xl border border-dashed border-[#E5E5E5] bg-[#F3F1ED] p-10 text-center space-y-3"
          >
            <Gift class="mx-auto h-10 w-10 text-[#737373]" aria-hidden="true" />
            <p class="text-sm font-bold text-[#141414]">
              {{ rewardsFilter === 'available' ? 'در حال حاضر جایزه فعالی ندارید' : 'هنوز جایزه‌ای برای شما ثبت نشده است' }}
            </p>
            <p class="text-xs text-[#525252]">
              با ثبت سفارش‌های بیشتر و دریافت کد VIP، جوایز اختصاصی برای شما فعال می‌شوند.
            </p>
          </div>

          <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2">
            <article
              v-for="reward in rewards"
              :key="reward.id"
              class="flex flex-col justify-between rounded-2xl border p-5 transition-colors"
              :class="reward.state === 'AVAILABLE' ? 'border-[#F59E0B]/50 bg-[#FFFDF7]' : 'border-[#E5E5E5] bg-white opacity-85'"
            >
              <div class="space-y-3">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <h3 class="text-base font-extrabold text-[#141414]">{{ reward.template_title }}</h3>
                    <p class="mt-0.5 text-xs font-bold text-[#C81E1E]">{{ rewardSummaryText(reward) }}</p>
                  </div>
                  <span
                    class="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                    :class="rewardStateMeta(reward.state).cls"
                  >
                    {{ rewardStateMeta(reward.state).label }}
                  </span>
                </div>

                <p v-if="reward.description" class="text-xs leading-relaxed text-[#525252]">
                  {{ reward.description }}
                </p>

                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#525252]">
                  <span v-if="reward.min_order_amount > 0">
                    حداقل خرید: <strong class="text-[#141414]">{{ formatToman(reward.min_order_amount) }}</strong>
                  </span>
                  <span>
                    دفعات استفاده: <strong class="text-[#141414]">{{ toPersianDigits(reward.uses_count) }} از {{ reward.max_uses ? toPersianDigits(reward.max_uses) : 'نامحدود' }}</strong>
                  </span>
                  <span>
                    انقضا: <strong class="text-[#141414]">{{ formatDateTime(reward.valid_until) }}</strong>
                  </span>
                </div>
              </div>

              <div v-if="reward.state === 'AVAILABLE'" class="mt-4 pt-3 border-t border-[#F3F1ED] flex justify-end">
                <NuxtLink
                  to="/menu"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#C81E1E] px-4 py-2 text-xs font-bold text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#991B1B] active:scale-[0.97]"
                >
                  <span>ثبت سفارش با این جایزه</span>
                </NuxtLink>
              </div>
            </article>
          </div>
        </section>

        <section
          v-else-if="activeTab === 'favorites'"
          class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm sm:p-8 space-y-6"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-xl font-bold text-[#141414]">محصولات مورد علاقه من</h2>
              <p class="mt-1 text-xs text-[#525252]">
                محصولاتی که با قلب نشانه‌گذاری کرده‌اید برای سفارش سریع‌تر اینجا نمایش داده می‌شوند.
              </p>
            </div>
            <NuxtLink
              to="/menu"
              class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-[#FAF8F5] px-4 py-2 text-xs font-bold text-[#141414] hover:border-[#C81E1E] hover:text-[#C81E1E]"
            >
              <span>مشاهده منوی کامل</span>
            </NuxtLink>
          </div>

          <OrderCardSkeleton v-if="favoritesStore.loading" :count="2" />

          <div
            v-else-if="favoritesStore.error"
            role="alert"
            class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-6 text-center space-y-3"
          >
            <p class="text-sm font-semibold text-[#C81E1E]">{{ favoritesStore.error }}</p>
            <button
              type="button"
              @click="favoritesStore.fetchFavorites(true)"
              class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-xs font-bold text-white"
            >
              تلاش مجدد
            </button>
          </div>

          <div
            v-else-if="favoritesStore.items.length === 0"
            class="rounded-2xl border border-dashed border-[#E5E5E5] bg-[#F3F1ED] p-10 text-center space-y-3"
          >
            <Heart class="mx-auto h-10 w-10 text-[#737373]" aria-hidden="true" />
            <p class="text-sm font-bold text-[#141414]">فهرست علاقه‌مندی‌های شما خالی است</p>
            <p class="text-xs text-[#525252]">
              روی آیکون قلب در کارت هر غذا بزنید تا به اینجا اضافه شود.
            </p>
          </div>

          <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ProductCard
              v-for="item in favoritesStore.items"
              :key="item.id"
              :product="item"
            />
          </div>
        </section>

        <section
          v-else-if="activeTab === 'notifications'"
          class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm sm:p-8 space-y-6"
        >
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="text-xl font-bold text-[#141414]">مرکز اعلان‌ها</h2>
              <p class="mt-1 text-xs text-[#525252]">
                اطلاع‌رسانی وضعیت سفارش‌ها، کد اشتراک VIP و جوایز اختصاصی
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="flex items-center gap-1 rounded-xl bg-[#FAF8F5] p-1 border border-[#E5E5E5]">
                <button
                  type="button"
                  @click="notificationsStore.fetchNotifications({ filter: 'all', reset: true })"
                  class="touch-target rounded-lg px-3 py-1.5 text-xs font-bold transition-colors"
                  :class="notificationsStore.filter === 'all' ? 'bg-[#C81E1E] text-white' : 'text-[#525252] hover:text-[#141414]'"
                >
                  همه
                </button>
                <button
                  type="button"
                  @click="notificationsStore.fetchNotifications({ filter: 'unread', reset: true })"
                  class="touch-target rounded-lg px-3 py-1.5 text-xs font-bold transition-colors"
                  :class="notificationsStore.filter === 'unread' ? 'bg-[#C81E1E] text-white' : 'text-[#525252] hover:text-[#141414]'"
                >
                  خوانده‌نشده
                </button>
              </div>
              <button
                v-if="notificationsStore.unreadCount > 0"
                type="button"
                :disabled="notificationsStore.markingAll"
                @click="notificationsStore.markAllRead()"
                class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#C81E1E]/25 bg-[#FEF2F2] px-4 py-2 text-xs font-bold text-[#C81E1E] transition-colors hover:bg-[#C81E1E] hover:text-white active:scale-[0.97] disabled:opacity-50"
              >
                <CheckCheck class="h-4 w-4" aria-hidden="true" />
                <span>خواندن همه</span>
              </button>
            </div>
          </div>

          <OrderCardSkeleton v-if="notificationsStore.loading && notificationsStore.items.length === 0" :count="3" />

          <div
            v-else-if="notificationsStore.error"
            role="alert"
            class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-6 text-center space-y-3"
          >
            <p class="text-sm font-semibold text-[#C81E1E]">{{ notificationsStore.error }}</p>
            <button
              type="button"
              @click="notificationsStore.fetchNotifications({ reset: true })"
              class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-xs font-bold text-white"
            >
              تلاش مجدد
            </button>
          </div>

          <div
            v-else-if="notificationsStore.items.length === 0"
            class="rounded-2xl border border-dashed border-[#E5E5E5] bg-[#F3F1ED] p-10 text-center space-y-3"
          >
            <Bell class="mx-auto h-10 w-10 text-[#737373]" aria-hidden="true" />
            <p class="text-sm font-bold text-[#141414]">
              {{ notificationsStore.filter === 'unread' ? 'اعلان خوانده‌نشده‌ای ندارید' : 'هنوز اعلانی ثبت نشده است' }}
            </p>
          </div>

          <div v-else class="space-y-3">
            <article
              v-for="item in notificationsStore.items"
              :key="item.id"
              class="rounded-2xl border p-4 transition-colors cursor-pointer"
              :class="item.is_read ? 'border-[#E5E5E5] bg-white' : 'border-[#C81E1E]/35 bg-[#FEF2F2]/40'"
              @click="handleNotificationRowClick(item)"
            >
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span
                    v-if="!item.is_read"
                    class="h-2.5 w-2.5 rounded-full bg-[#C81E1E]"
                    aria-label="خوانده‌نشده"
                  />
                  <h3 class="text-sm font-extrabold text-[#141414]">{{ item.title }}</h3>
                </div>
                <span class="text-[11px] text-[#737373]">
                  {{ formatDateTime(item.created_at) }}
                </span>
              </div>
              <p class="mt-2 text-xs leading-relaxed text-[#525252]">
                {{ item.message }}
              </p>
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span
                  v-if="item.order_id !== null"
                  class="text-xs font-bold text-[#C81E1E]"
                >
                  مشاهده جزئیات سفارش #{{ toPersianDigits(item.order_id) }}
                </span>
                <button
                  v-if="!item.is_read"
                  type="button"
                  @click.stop="notificationsStore.markRead(item.id)"
                  class="touch-target rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#141414] hover:border-[#C81E1E] hover:text-[#C81E1E]"
                >
                  علامت‌گذاری به‌عنوان خوانده‌شده
                </button>
              </div>
            </article>
          </div>
        </section>
      </div>
    </div>

    <dialog
      ref="addressDialogRef"
      closedby="any"
      aria-labelledby="address-dialog-title"
      class="modal-top-layer m-auto w-full max-w-lg rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <div class="p-6 sm:p-8">
        <div class="mb-6 flex items-center justify-between gap-4">
          <h2 id="address-dialog-title" class="text-xl font-extrabold text-[#141414]">
            {{ editingAddressId !== null ? 'ویرایش نشانی' : 'افزودن نشانی جدید' }}
          </h2>
          <button
            type="button"
            class="touch-target rounded-full px-3 py-1.5 text-sm font-semibold text-[#525252] hover:bg-[#FAF8F5]"
            @click="closeAddressDialog"
          >
            بستن
          </button>
        </div>

        <div
          v-if="formError"
          role="alert"
          aria-live="polite"
          class="mb-4 rounded-xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-3 text-sm font-medium text-[#C81E1E]"
        >
          {{ formError }}
        </div>

        <form class="space-y-4" novalidate @submit.prevent="handleSaveAddress">
          <div>
            <label for="addr-title" class="mb-1.5 block text-sm font-semibold text-[#141414]">
              عنوان نشانی
            </label>
            <input
              id="addr-title"
              v-model="form.title"
              type="text"
              autocomplete="address-level2"
              placeholder="مثلاً منزل یا محل کار"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-3 text-sm text-[#141414] focus:border-[#C81E1E] focus:bg-white focus:outline-none"
            />
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label for="addr-recipient-name" class="mb-1.5 block text-sm font-semibold text-[#141414]">
                نام تحویل‌گیرنده
              </label>
              <input
                id="addr-recipient-name"
                v-model="form.recipient_name"
                type="text"
                autocomplete="name"
                class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-3 text-sm text-[#141414] focus:border-[#C81E1E] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label for="addr-recipient-phone" class="mb-1.5 block text-sm font-semibold text-[#141414]">
                شماره تماس تحویل‌گیرنده
              </label>
              <input
                id="addr-recipient-phone"
                v-model="form.recipient_phone"
                type="tel"
                dir="ltr"
                autocomplete="tel"
                inputmode="tel"
                placeholder="09123456789"
                class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-3 text-sm text-[#141414] focus:border-[#C81E1E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label for="addr-text" class="mb-1.5 block text-sm font-semibold text-[#141414]">
              نشانی کامل پستی *
            </label>
            <textarea
              id="addr-text"
              v-model="form.address_text"
              rows="3"
              autocomplete="street-address"
              required
              placeholder="خیابان، کوچه، پلاک و واحد را دقیق بنویسید"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-3 text-sm text-[#141414] focus:border-[#C81E1E] focus:bg-white focus:outline-none"
              :aria-invalid="Boolean(addressTextError)"
              @blur="touched.address_text = true"
            />
            <p v-if="addressTextError" class="mt-1 text-xs font-medium text-[#C81E1E]">
              {{ addressTextError }}
            </p>
          </div>

          <label class="flex cursor-pointer items-center gap-3 rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] p-3.5 text-sm">
            <input
              v-model="form.is_out_of_zone"
              type="checkbox"
              class="h-4 w-4 accent-[#C81E1E]"
            />
            <span>
              نشانی خارج از محدوده اصلی است (تعرفه ارسال: {{ formatToman(form.is_out_of_zone ? cmsStore.outZoneFee : cmsStore.inZoneFee) }})
            </span>
          </label>

          <label class="flex cursor-pointer items-center gap-3 rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] p-3.5 text-sm">
            <input
              v-model="form.is_default"
              type="checkbox"
              class="h-4 w-4 accent-[#C81E1E]"
            />
            <span>تنظیم به عنوان نشانی پیش‌فرض</span>
          </label>

          <div
            v-if="editingAddressId === null && authStore.isAddressLimitReached"
            class="space-y-2 rounded-xl border border-[#F59E0B]/50 bg-[#FFFBEB] p-3.5"
          >
            <p class="text-xs font-bold text-[#B45309]">
              شما به سقف مجاز ۴ نشانی رسیده‌اید. برای ثبت نشانی جدید، یکی از نشانی‌های فعلی را جایگزین کنید:
            </p>
            <label for="addr-replace" class="block text-xs font-semibold text-[#141414]">
              جایگزینی با نشانی *
            </label>
            <select
              id="addr-replace"
              v-model.number="form.replace_address_id"
              required
              class="w-full rounded-xl border border-[#E5E5E5] bg-white px-3 py-2.5 text-xs text-[#141414] focus:border-[#C81E1E] focus:outline-none"
            >
              <option
                v-for="addr in authStore.addresses"
                :key="addr.id"
                :value="addr.id"
              >
                {{ addr.title || 'نشانی' }}: {{ addr.address_text }}
              </option>
            </select>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              class="touch-target rounded-full border border-[#E5E5E5] bg-white px-6 py-2.5 text-sm font-semibold text-[#141414] hover:bg-[#FAF8F5]"
              @click="closeAddressDialog"
            >
              انصراف
            </button>
            <button
              type="submit"
              :disabled="savingAddress"
              class="touch-target rounded-full bg-[#C81E1E] px-7 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-60"
            >
              {{
                savingAddress
                  ? 'در حال ذخیره...'
                  : editingAddressId === null && authStore.isAddressLimitReached
                    ? 'جایگزینی و ذخیره نشانی'
                    : 'ذخیره نشانی'
              }}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  </main>
</template>
