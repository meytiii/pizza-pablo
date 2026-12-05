<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  ArrowRight,
  Clock,
  RefreshCw,
  CheckCircle2,
  XCircle,
  CreditCard,
  MapPin,
  Store,
  RotateCcw,
  AlertTriangle,
  Phone,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import OrderDetailSkeleton from '~/components/skeletons/OrderDetailSkeleton.vue'
import { storefrontApi, openOrderStream } from '~/api'
import { useAuthStore } from '~/stores/auth'
import { useCartStore } from '~/stores/cart'
import { useCmsStore } from '~/stores/cms'
import { useNotificationsStore } from '~/stores/notifications'
import { usePersian } from '~/composables/usePersian'
import type { OrderRead, OrderStreamToken } from '~/types'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import BlurReveal from '~/components/ui/BlurReveal.vue'

const route = useRoute()
const authStore = useAuthStore()
const cartStore = useCartStore()
const cmsStore = useCmsStore()
const notificationsStore = useNotificationsStore()
const { formatToman, toPersianDigits, formatTime, formatDateTime, formatCountdown } = usePersian()

const orderId = Number(route.params.id)
const order = ref<OrderRead | null>(null)
const loading = ref(true)
const error = ref('')
const retrying = ref(false)
const reordering = ref(false)
const showCancelRequestForm = ref(false)
const cancelReason = ref('')
const requestingCancel = ref(false)
const remainingSeconds = ref(0)
const lastUpdatedText = ref('')
const liveConnected = ref(false)

let unsubscribeStream: (() => void) | null = null
let streamTokenTimer: ReturnType<typeof setTimeout> | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let safetyPollHandle: ReturnType<typeof setInterval> | null = null
let countdownHandle: ReturnType<typeof setInterval> | null = null
let reconnectAttempts = 0
let connectGeneration = 0

const isLiveStatus = computed(() => {
  if (!order.value) return false
  return (
    order.value.status === 'PENDING_PAYMENT' ||
    order.value.status === 'PROCESSING' ||
    order.value.status === 'READY'
  )
})

const canRequestCancellation = computed(() => {
  if (!order.value) return false
  if (order.value.cancellation_status_info) {
    return order.value.cancellation_status_info.can_request_cancellation
  }
  return (
    order.value.payment_status === 'PAID' &&
    (order.value.status === 'PROCESSING' || order.value.status === 'READY') &&
    !order.value.cancellation_requested
  )
})

const cancellationInfo = computed(() => order.value?.cancellation_status_info ?? null)
const supportPhoneHref = computed(() => {
  const clean = cmsStore.supportPhone.replace(/[^\d+]/g, '')
  return clean ? `tel:${clean}` : ''
})

const handleReorder = async () => {
  if (!order.value) return
  reordering.value = true
  try {
    const [reorderRes, catalogProducts] = await Promise.all([
      storefrontApi.orders.reorder(order.value.id),
      storefrontApi.catalog.getAllProducts(),
    ])
    const addedCount = cartStore.applyReorder(reorderRes, catalogProducts)
    for (const warning of reorderRes.warnings) {
      toast.warning(warning)
    }
    if (addedCount > 0) {
      toast.success(`${toPersianDigits(addedCount)} قلم به سبد خرید اضافه شد`)
      cartStore.openCart()
    } else {
      toast.error('هیچ‌یک از اقلام این سفارش در حال حاضر موجود نیست')
    }
  } catch (err: any) {
    toast.error(err?.message || 'خطا در سفارش مجدد')
  } finally {
    reordering.value = false
  }
}

const handleRequestCancellation = async () => {
  if (!order.value) return
  requestingCancel.value = true
  try {
    order.value = await storefrontApi.orders.requestCancellation(
      order.value.id,
      cancelReason.value.trim()
    )
    showCancelRequestForm.value = false
    cancelReason.value = ''
    toast.success('درخواست لغو سفارش برای مدیر رستوران ارسال شد')
  } catch (err: any) {
    toast.error(err?.message || 'خطا در ثبت درخواست لغو')
  } finally {
    requestingCancel.value = false
  }
}

const updateExpiryCountdown = () => {
  if (!order.value || order.value.status !== 'PENDING_PAYMENT' || !order.value.expires_at) {
    remainingSeconds.value = 0
    return
  }
  const diff = Math.floor((new Date(order.value.expires_at).getTime() - Date.now()) / 1000)
  remainingSeconds.value = Math.max(0, diff)
}

const fetchOrder = async (silent = false) => {
  if (!silent) loading.value = true
  try {
    order.value = await storefrontApi.orders.getOrder(orderId)
    error.value = ''
    updateExpiryCountdown()
    lastUpdatedText.value = formatTime(new Date().toISOString())
  } catch (err: any) {
    if (!silent || !order.value) {
      error.value = err?.message || 'سفارش یافت نشد.'
    }
  } finally {
    loading.value = false
  }
}

const handleRetryPayment = async () => {
  if (!order.value) return
  retrying.value = true
  try {
    const res = await storefrontApi.payments.retryPayment(order.value.id)
    await navigateTo(res.payment_url, { external: res.payment_url.startsWith('http') })
  } catch (err: any) {
    toast.error(err?.message || 'امکان شروع پرداخت وجود ندارد')
    retrying.value = false
  }
}

const activeStepIndex = computed(() => {
  if (!order.value) return 0
  switch (order.value.status) {
    case 'PENDING_PAYMENT':
      return 0
    case 'PROCESSING':
      return 1
    case 'READY':
      return 2
    case 'COMPLETED':
      return 3
    default:
      return -1
  }
})

const closeStream = () => {
  if (unsubscribeStream) {
    unsubscribeStream()
    unsubscribeStream = null
  }
  if (streamTokenTimer) {
    clearTimeout(streamTokenTimer)
    streamTokenTimer = null
  }
  liveConnected.value = false
}

const stopLiveTracking = () => {
  closeStream()
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (safetyPollHandle) {
    clearInterval(safetyPollHandle)
    safetyPollHandle = null
  }
  reconnectAttempts = 0
  connectGeneration += 1
}

const handleStreamEvent = async (payload: unknown) => {
  const event = payload as { event_type?: string }
  if (event?.event_type === 'notification.created') {
    void notificationsStore.fetchUnreadCount()
    return
  }
  await fetchOrder(true)
  if (!isLiveStatus.value) stopLiveTracking()
}

const scheduleReconnect = () => {
  if (reconnectTimer) return
  const delay = Math.min(60_000, 5_000 * 2 ** reconnectAttempts)
  reconnectAttempts += 1
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    void connectStream()
  }, delay)
}

const connectStream = async () => {
  if (!import.meta.client) return
  const generation = ++connectGeneration
  closeStream()
  if (!authStore.isAuthenticated || !isLiveStatus.value) return

  let token: OrderStreamToken
  try {
    token = await storefrontApi.orders.requestStreamToken(orderId)
  } catch {
    if (generation === connectGeneration) scheduleReconnect()
    return
  }
  if (generation !== connectGeneration || !isLiveStatus.value) return

  unsubscribeStream = openOrderStream(`/api/v1/storefront/orders/${orderId}/stream/`, {
    query: { stream_token: token.stream_token },
    onOpen: () => {
      if (generation !== connectGeneration) return
      reconnectAttempts = 0
      liveConnected.value = true
    },
    onEvent: handleStreamEvent,
    onError: () => {
      if (generation !== connectGeneration) return
      closeStream()
      scheduleReconnect()
    },
  })

  const leadSeconds = Math.min(60, Math.max(15, Math.round(token.expires_in / 5)))
  streamTokenTimer = setTimeout(
    () => {
      void connectStream()
    },
    Math.max(10, token.expires_in - leadSeconds) * 1000
  )
}

onMounted(async () => {
  await Promise.all([cmsStore.fetchAll(), authStore.hydrateSession()])
  if (!authStore.isAuthenticated) {
    loading.value = false
    return
  }
  await Promise.all([fetchOrder(false), notificationsStore.fetchUnreadCount()])
  if (isLiveStatus.value) {
    void connectStream()
    safetyPollHandle = setInterval(() => {
      if (isLiveStatus.value) {
        void fetchOrder(true)
      } else {
        stopLiveTracking()
      }
    }, 60_000)
  }
  countdownHandle = setInterval(() => {
    updateExpiryCountdown()
  }, 1000)
})

onUnmounted(() => {
  stopLiveTracking()
  if (countdownHandle) clearInterval(countdownHandle)
})

useHead(() => ({
  title: order.value
    ? `پیگیری سفارش #${toPersianDigits(order.value.daily_number || order.value.id)} | پیتزا پابلو`
    : 'جزئیات سفارش | پیتزا پابلو',
}))
</script>

<template>
  <main class="min-h-screen bg-[var(--color-surface-soft)]/40 py-8 sm:py-14">
    <div class="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-6">
      <div class="flex items-center justify-between gap-4">
        <NuxtLink
          to="/orders"
          class="inline-flex items-center gap-2 text-xs font-bold text-[var(--color-text-secondary)] hover:text-[var(--color-brand-red)]"
        >
          <ArrowRight :size="15" aria-hidden="true" class="icon-directional" />
          <span>بازگشت به لیست سفارش‌ها</span>
        </NuxtLink>

        <div v-if="order && isLiveStatus" class="flex items-center gap-3 text-xs text-[var(--color-text-secondary)]">
          <span class="inline-flex items-center gap-1.5">
            <span
              class="h-2 w-2 rounded-full"
              :class="liveConnected ? 'bg-[var(--color-brand-success)]' : 'bg-[var(--color-text-muted)]'"
              aria-hidden="true"
            />
            <span>{{ liveConnected ? 'پیگیری زنده متصل است' : 'در حال اتصال به پیگیری زنده...' }}</span>
            <span v-if="lastUpdatedText">(آخرین: {{ lastUpdatedText }})</span>
          </span>
          <button
            type="button"
            @click="fetchOrder(false)"
            class="touch-target inline-flex items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-white px-3 py-1.5 font-bold text-[var(--color-brand-red)]"
          >
            <RefreshCw :size="13" aria-hidden="true" />
            <span>بروزرسانی</span>
          </button>
        </div>
      </div>

      <div
        v-if="!authStore.isAuthenticated"
        class="rounded-3xl border border-[var(--color-border-subtle)] bg-white p-8 text-center space-y-4"
      >
        <p class="text-sm font-bold text-[var(--color-text-primary)]">
          برای مشاهده جزئیات این سفارش ابتدا وارد حساب کاربری شوید.
        </p>
        <GooeyButton variant="primary" size="md" @click="authStore.openAuthModal(() => fetchOrder(false))">
          <span>ورود با کد پیامکی</span>
        </GooeyButton>
      </div>

      <OrderDetailSkeleton v-else-if="loading" />

      <div
        v-else-if="error || !order"
        role="alert"
        class="rounded-3xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] p-8 text-center space-y-3"
      >
        <p class="text-sm font-bold text-[var(--color-danger)]">{{ error || 'سفارش یافت نشد' }}</p>
        <NuxtLink to="/orders" class="text-xs font-bold text-[var(--color-brand-red)] underline">
          بازگشت به سفارش‌های من
        </NuxtLink>
      </div>

      <template v-else>
        <section v-reveal class="rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 sm:p-8 shadow-[var(--shadow-sm)] space-y-6">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-5">
            <div class="space-y-1">
              <BlurReveal
                as="h1"
                class="text-xl sm:text-2xl font-extrabold text-[var(--color-brand-red)]"
                :text="order.daily_number ? `سفارش نوبت #${toPersianDigits(order.daily_number)}` : `سفارش #${toPersianDigits(order.id)}`"
              />
              <p class="text-xs text-[var(--color-text-secondary)]">
                زمان ثبت: {{ formatDateTime(order.created_at) }}
              </p>
            </div>

            <div class="flex flex-col items-end gap-2 text-end">
              <p class="text-lg font-extrabold text-[var(--color-brand-red)]">
                {{ formatToman(order.total_amount) }}
              </p>
              <p class="text-xs text-[var(--color-text-secondary)]">
                زمان آماده‌سازی: {{ toPersianDigits(order.prep_time_minutes) }} دقیقه
                <span v-if="order.expected_ready_at">
                  (تحویل حدود <bdi>{{ formatTime(order.expected_ready_at) }}</bdi>)
                </span>
              </p>
              <div class="flex flex-wrap items-center justify-end gap-2">
                <a
                  v-if="supportPhoneHref"
                  :href="supportPhoneHref"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-white px-4 py-1.5 text-xs font-bold text-[var(--color-text-primary)] hover:border-[var(--color-brand-red)] hover:text-[var(--color-brand-red)] transition-colors"
                >
                  <Phone :size="13" aria-hidden="true" />
                  <span>پشتیبانی: <bdi dir="ltr">{{ toPersianDigits(cmsStore.supportPhone) }}</bdi></span>
                </a>
                <button
                  type="button"
                  :disabled="reordering"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[var(--color-brand-red)]/30 bg-[var(--color-surface-soft)] px-4 py-1.5 text-xs font-bold text-[var(--color-brand-red)] hover:bg-[var(--color-brand-red)] hover:text-white transition-colors disabled:opacity-60"
                  @click="handleReorder"
                >
                  <RotateCcw :size="13" aria-hidden="true" />
                  <span>{{ reordering ? 'در حال افزودن...' : 'سفارش مجدد' }}</span>
                </button>
                <button
                  v-if="canRequestCancellation"
                  type="button"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#C81E1E]/25 bg-[#FEF2F2] px-4 py-1.5 text-xs font-bold text-[#C81E1E] hover:bg-[#C81E1E] hover:text-white transition-colors"
                  @click="showCancelRequestForm = !showCancelRequestForm"
                >
                  <XCircle :size="13" aria-hidden="true" />
                  <span>درخواست لغو سفارش</span>
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="showCancelRequestForm && canRequestCancellation"
            class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2]/50 p-4 space-y-3 text-xs"
          >
            <p class="font-bold text-[#C81E1E]">
              ثبت درخواست لغو سفارش پرداخت‌شده (پس از تایید مدیر رستوران مبلغ عودت داده می‌شود)
            </p>
            <label for="order-cancel-reason" class="visually-hidden">دلیل درخواست لغو</label>
            <textarea
              id="order-cancel-reason"
              v-model="cancelReason"
              v-autogrow
              rows="2"
              maxlength="250"
              placeholder="دلیل درخواست لغو خود را بنویسید (اختیاری)..."
              class="w-full rounded-xl border border-[#E5E5E5] bg-white p-3 text-xs text-[#141414] focus:border-[#C81E1E] focus:outline-none focus:ring-2 focus:ring-[var(--color-border-focus)]"
            />
            <div class="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                class="touch-target rounded-full border border-[#E5E5E5] bg-white px-4 py-1.5 font-semibold text-[#141414]"
                @click="showCancelRequestForm = false"
              >
                انصراف
              </button>
              <button
                type="button"
                :disabled="requestingCancel"
                class="touch-target rounded-full bg-[#C81E1E] px-5 py-1.5 font-bold text-white hover:opacity-90 disabled:opacity-60"
                @click="handleRequestCancellation"
              >
                {{ requestingCancel ? 'در حال ارسال...' : 'ارسال درخواست لغو' }}
              </button>
            </div>
          </div>

          <div
            v-if="cancellationInfo?.state === 'REQUESTED_PENDING_REVIEW' || (order.cancellation_requested && order.status !== 'CANCELED')"
            role="status"
            class="flex items-start gap-2.5 rounded-2xl border border-[var(--color-warning)]/35 bg-[var(--color-warning-bg)] p-4 text-xs text-[var(--color-warning)]"
          >
            <AlertTriangle :size="18" aria-hidden="true" class="mt-0.5 shrink-0" />
            <div class="space-y-1">
              <p class="font-bold">
                {{ cancellationInfo?.message || 'درخواست لغو شما ثبت شده و در انتظار بررسی مدیر رستوران است.' }}
              </p>
              <p v-if="order.cancellation_request_reason">علت ثبت‌شده: {{ order.cancellation_request_reason }}</p>
              <p v-if="supportPhoneHref" class="pt-0.5">
                پیگیری تلفنی:
                <a :href="supportPhoneHref" dir="ltr" class="font-bold underline">
                  {{ toPersianDigits(cmsStore.supportPhone) }}
                </a>
              </p>
            </div>
          </div>

          <div
            v-if="order.status === 'CANCELED'"
            role="alert"
            class="rounded-2xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] p-4 text-xs space-y-1.5 text-[var(--color-danger)]"
          >
            <div class="flex items-center gap-2 font-bold text-sm">
              <XCircle :size="18" aria-hidden="true" />
              <span>این سفارش لغو شده است</span>
            </div>
            <p v-if="order.cancellation_reason">علت: {{ order.cancellation_reason }}</p>
            <p
              v-if="cancellationInfo?.state === 'APPROVED_AWAITING_REFUND' || order.payment_status === 'AWAITING_REFUND'"
              class="font-bold"
            >
              {{ cancellationInfo?.message || 'وضعیت مالی: در انتظار عودت وجه توسط مدیریت رستوران.' }}
            </p>
            <p
              v-else-if="cancellationInfo?.state === 'APPROVED_REFUNDED' || order.payment_status === 'REFUNDED'"
              class="font-bold text-[var(--color-brand-success)]"
            >
              {{ cancellationInfo?.message || 'مبلغ سفارش به حساب شما بازگردانده شد.' }}
              <span v-if="order.refund_card_number || order.refund_tracking_code" class="ms-1">
                (کارت <bdi>{{ order.refund_card_number }}</bdi>، کد پیگیری <bdi>{{ order.refund_tracking_code }}</bdi>)
              </span>
            </p>
            <p v-if="supportPhoneHref" class="text-[var(--color-text-primary)]">
              پشتیبانی:
              <a :href="supportPhoneHref" dir="ltr" class="font-bold underline">
                {{ toPersianDigits(cmsStore.supportPhone) }}
              </a>
            </p>
          </div>

          <div v-else class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div
              v-for="(label, idx) in ['در انتظار پرداخت', 'در حال آماده‌سازی', 'آماده تحویل', 'تحویل‌داده‌شده']"
              :key="label"
              class="rounded-2xl border p-3.5 text-xs transition-colors"
              :class="
                idx <= activeStepIndex
                  ? 'border-[var(--color-brand-red)] bg-[var(--color-surface-soft)] text-[var(--color-brand-red)] font-bold'
                  : 'border-[var(--color-border-subtle)] bg-white text-[var(--color-text-muted)]'
              "
            >
              <div class="flex items-center justify-between mb-1">
                <span>مرحله {{ toPersianDigits(idx + 1) }}</span>
                <CheckCircle2 v-if="idx <= activeStepIndex" :size="15" aria-hidden="true" class="enter-pop" />
              </div>
              <p>{{ label }}</p>
            </div>
          </div>

          <div
            v-if="order.status === 'PENDING_PAYMENT' && order.payment_status === 'UNPAID'"
            class="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-[var(--color-warning)]/30 bg-[var(--color-warning-bg)] p-4"
          >
            <div class="flex items-center gap-2.5 text-xs font-bold text-[var(--color-warning)]">
              <Clock :size="18" aria-hidden="true" class="shrink-0" />
              <span v-if="remainingSeconds > 0">
                مهلت پرداخت آنلاین: <bdi>{{ formatCountdown(remainingSeconds) }}</bdi> (پس از انقضا، سفارش خودکار لغو می‌شود)
              </span>
              <span v-else>
                مهلت پرداخت به پایان رسیده است.
              </span>
            </div>
            <GooeyButton
              v-if="remainingSeconds > 0"
              variant="primary"
              size="sm"
              :disabled="retrying"
              @click="handleRetryPayment"
            >
              <CreditCard :size="15" aria-hidden="true" />
              <span>{{ retrying ? 'در حال انتقال...' : 'پرداخت سفارش' }}</span>
            </GooeyButton>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div class="rounded-2xl bg-[var(--color-surface-soft)] p-4 space-y-1.5">
              <p class="font-bold text-[var(--color-text-primary)] flex items-center gap-1.5">
                <MapPin v-if="order.delivery_type === 'DELIVERY'" :size="15" aria-hidden="true" class="text-[var(--color-brand-red)]" />
                <Store v-else :size="15" aria-hidden="true" class="text-[var(--color-brand-red)]" />
                <span>{{ order.delivery_type === 'DELIVERY' ? 'ارسال با پیک' : 'تحویل حضوری' }}</span>
              </p>
              <p v-if="order.delivery_address_snapshot" class="text-[var(--color-text-secondary)] leading-relaxed">
                {{ order.delivery_address_snapshot }}
              </p>
              <p class="text-[var(--color-text-secondary)]">
                تحویل‌گیرنده: {{ order.delivery_recipient_name }} <bdi>{{ toPersianDigits(order.delivery_recipient_phone) }}</bdi>
              </p>
            </div>

            <div class="rounded-2xl bg-[var(--color-surface-soft)] p-4 space-y-1.5">
              <p class="font-bold text-[var(--color-text-primary)]">یادداشت برای آشپزخانه</p>
              <p class="text-[var(--color-text-secondary)]">
                {{ order.notes_to_kitchen || 'یادداشتی ثبت نشده است.' }}
              </p>
            </div>
          </div>

          <div class="space-y-3">
            <h2 class="text-sm font-bold text-[var(--color-text-primary)]">
              جزئیات اقلام فاکتور (قیمت ثابت لحظه سفارش)
            </h2>
            <div class="divide-y divide-[var(--color-border-subtle)] rounded-2xl border border-[var(--color-border-subtle)]">
              <div
                v-for="item in order.items"
                :key="item.id"
                class="flex items-start justify-between gap-4 p-4 text-xs"
                :class="item.is_reward_item ? 'bg-[#FFFDF7]' : ''"
              >
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <p class="font-bold text-[var(--color-text-primary)]">
                      {{ item.product_name_snapshot }}
                      <span class="text-[var(--color-text-secondary)]">
                        ({{ toPersianDigits(item.quantity) }} × {{ formatToman(item.unit_price_snapshot) }})
                      </span>
                    </p>
                    <span
                      v-if="item.is_reward_item"
                      class="rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#92400E]"
                    >
                      جایزه اشتراک
                    </span>
                  </div>
                  <p
                    v-for="addon in item.addons"
                    :key="addon.addon_id"
                    class="text-[11px] text-[var(--color-text-secondary)]"
                  >
                    + {{ addon.addon_name_snapshot }} ({{ toPersianDigits(addon.quantity) }} × {{ formatToman(addon.unit_price_snapshot) }})
                  </p>
                </div>
                <strong
                  class="shrink-0"
                  :class="item.is_reward_item ? 'text-[#15803D]' : 'text-[var(--color-brand-red)]'"
                >
                  {{ formatToman(item.line_total) }}
                </strong>
              </div>
            </div>

            <div class="rounded-2xl bg-[var(--color-surface-soft)] p-4 space-y-1.5 text-xs">
              <div class="flex items-center justify-between text-[var(--color-text-secondary)]">
                <span>جمع اقلام:</span>
                <strong>{{ formatToman(order.subtotal) }}</strong>
              </div>
              <div class="flex items-center justify-between text-[var(--color-text-secondary)]">
                <span>هزینه بسته‌بندی:</span>
                <strong>{{ order.packaging_fee === 0 ? 'رایگان' : formatToman(order.packaging_fee) }}</strong>
              </div>
              <div class="flex items-center justify-between text-[var(--color-text-secondary)]">
                <span>هزینه ارسال:</span>
                <strong>{{ order.delivery_fee === 0 ? 'رایگان' : formatToman(order.delivery_fee) }}</strong>
              </div>
              <div v-if="order.discount_amount > 0" class="flex items-center justify-between text-[#1E5E22]">
                <span>
                  تخفیف
                  <span v-if="order.promo_code_snapshot">(<bdi dir="ltr">{{ order.promo_code_snapshot }}</bdi>)</span>:
                </span>
                <strong>- {{ formatToman(order.discount_amount) }}</strong>
              </div>
              <div
                v-if="(order.reward_discount_amount ?? 0) > 0 || order.reward_title_snapshot"
                class="flex items-center justify-between text-[#92400E]"
              >
                <span>جایزه ({{ order.reward_title_snapshot || 'باشگاه مشتریان' }}):</span>
                <strong>
                  {{ (order.reward_discount_amount ?? 0) > 0 ? `- ${formatToman(order.reward_discount_amount!)}` : 'اعمال‌شده' }}
                </strong>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-[var(--color-border-subtle)] text-sm font-extrabold text-[var(--color-brand-red)]">
                <span>مبلغ کل:</span>
                <span>{{ formatToman(order.total_amount) }}</span>
              </div>
            </div>
          </div>
        </section>
      </template>
    </div>
  </main>
</template>
