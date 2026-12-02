<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import {
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  MapPin,
  Printer,
  RefreshCw,
  Timer,
  XCircle,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeReload } from '~/composables/useBackofficeReload'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import AdminCardSkeleton from '~/components/skeletons/AdminCardSkeleton.vue'
import { backofficeApi, subscribeOrderStream } from '~/services/api'
import type { LiveOrderBackoffice } from '~/types'

definePageMeta({
  backoffice: {
    title: 'POS زنده آشپزخانه',
    subtitle: 'پایش لحظه‌ای سفارش‌های پرداخت‌شده به ترتیب زمان تحویل',
  },
})

useBackofficeReload(fetchLiveOrders)

const { formatDateTime, formatTime, formatToman, toPersianDigits } = usePersian()

const liveOrders = ref<LiveOrderBackoffice[]>([])
const loading = ref(true)
const errorMessage = ref('')
const autoRefresh = ref(true)
const soundEnabled = ref(false)
const lastUpdatedAt = ref<string | null>(null)
const prepInputs = reactive<Record<number, number>>({})
const busyOrderIds = reactive<Record<number, boolean>>({})

const receiptToPrint = ref<LiveOrderBackoffice | null>(null)
const cancelDialogRef = ref<HTMLDialogElement | null>(null)
const orderToCancel = ref<LiveOrderBackoffice | null>(null)
const cancelReason = ref('')
const canceling = ref(false)

useDialogLightDismiss(cancelDialogRef, () => {
  closeCancelDialog()
})

let pollTimer: number | null = null
let unsubscribeStream: (() => void) | null = null
let audioCtx: AudioContext | null = null

const unprintedCount = computed(() => liveOrders.value.filter(o => !o.is_printed).length)
const processingCount = computed(() => liveOrders.value.filter(o => o.status === 'PROCESSING').length)
const readyCount = computed(() => liveOrders.value.filter(o => o.status === 'READY').length)

function isOverdue(order: LiveOrderBackoffice): boolean {
  if (order.status !== 'PROCESSING' || !order.expected_ready_at) return false
  return new Date(order.expected_ready_at).getTime() < Date.now()
}

function playNotificationChime() {
  if (!soundEnabled.value || !import.meta.client) return
  try {
    if (!audioCtx) {
      audioCtx = new AudioContext()
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume()
    }
    const now = audioCtx.currentTime
    const frequencies = [587.33, 880]
    frequencies.forEach((freq, idx) => {
      if (!audioCtx) return
      const osc = audioCtx.createOscillator()
      const gain = audioCtx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.16)
      gain.gain.setValueAtTime(0.08, now + idx * 0.16)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.25)
      osc.connect(gain)
      gain.connect(audioCtx.destination)
      osc.start(now + idx * 0.16)
      osc.stop(now + idx * 0.16 + 0.26)
    })
  } catch {
  }
}

function toggleSound() {
  soundEnabled.value = !soundEnabled.value
  if (soundEnabled.value) {
    try {
      if (!audioCtx) audioCtx = new AudioContext()
      if (audioCtx.state === 'suspended') audioCtx.resume()
      playNotificationChime()
    } catch {
    }
  }
}

async function fetchLiveOrders(silent = false) {
  if (!silent) loading.value = true
  errorMessage.value = ''
  try {
    const data = await backofficeApi.orders.getLiveOrders()
    liveOrders.value = data
    for (const order of data) {
      if (prepInputs[order.id] === undefined) {
        prepInputs[order.id] = order.prep_time_minutes
      }
    }
    lastUpdatedAt.value = new Date().toISOString()
    if (data.some(o => !o.is_printed)) {
      playNotificationChime()
    }
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : 'خطا در دریافت سفارش‌های زنده'
  } finally {
    loading.value = false
  }
}

async function handlePrint(order: LiveOrderBackoffice) {
  busyOrderIds[order.id] = true
  try {
    if (!order.is_printed) {
      await backofficeApi.orders.markPrinted(order.id)
    }
    receiptToPrint.value = order
    await nextTick()
    window.print()
    await fetchLiveOrders(true)
    toast.success(`فیش سفارش #${toPersianDigits(order.daily_number ?? order.id)} چاپ شد`)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در ثبت چاپ فیش')
  } finally {
    busyOrderIds[order.id] = false
  }
}

async function handleUpdatePrepTime(order: LiveOrderBackoffice) {
  const nextMinutes = Number(prepInputs[order.id])
  if (!Number.isFinite(nextMinutes) || nextMinutes < 1) {
    toast.error('زمان آماده‌سازی باید حداقل ۱ دقیقه باشد')
    return
  }
  busyOrderIds[order.id] = true
  try {
    await backofficeApi.orders.updatePrepTime(order.id, Math.round(nextMinutes))
    await fetchLiveOrders(true)
    toast.success('زمان آماده‌سازی به‌روزرسانی شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در تغییر زمان آماده‌سازی')
  } finally {
    busyOrderIds[order.id] = false
  }
}

async function handleMarkReady(order: LiveOrderBackoffice) {
  busyOrderIds[order.id] = true
  try {
    await backofficeApi.orders.markReady(order.id)
    await fetchLiveOrders(true)
    toast.success(`سفارش #${toPersianDigits(order.daily_number ?? order.id)} آماده تحویل شد`)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در تغییر وضعیت')
  } finally {
    busyOrderIds[order.id] = false
  }
}

async function handleMarkCompleted(order: LiveOrderBackoffice) {
  busyOrderIds[order.id] = true
  try {
    await backofficeApi.orders.markCompleted(order.id)
    await fetchLiveOrders(true)
    toast.success(`سفارش #${toPersianDigits(order.daily_number ?? order.id)} تکمیل شد`)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در تکمیل سفارش')
  } finally {
    busyOrderIds[order.id] = false
  }
}

function openCancelDialog(order: LiveOrderBackoffice) {
  orderToCancel.value = order
  cancelReason.value = ''
  cancelDialogRef.value?.showModal()
}

async function closeCancelDialog() {
  await closeDialogSmoothly(cancelDialogRef.value)
  orderToCancel.value = null
  cancelReason.value = ''
}

async function confirmCancelOrder() {
  if (!orderToCancel.value) return
  canceling.value = true
  try {
    await backofficeApi.orders.cancelOrder(orderToCancel.value.id, cancelReason.value.trim())
    await closeCancelDialog()
    await fetchLiveOrders(true)
    toast.success('سفارش لغو و برای عودت ثبت شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در لغو سفارش')
  } finally {
    canceling.value = false
  }
}

onMounted(() => {
  fetchLiveOrders()
  unsubscribeStream = subscribeOrderStream((evt) => {
    if (!autoRefresh.value) return
    void fetchLiveOrders(true)
    if (
      evt.event_type === 'order.payment_verified' ||
      evt.event_type === 'order.cancellation_requested'
    ) {
      playNotificationChime()
    }
  })
  pollTimer = window.setInterval(() => {
    if (autoRefresh.value) {
      fetchLiveOrders(true)
    }
  }, 10000)
})

onUnmounted(() => {
  if (unsubscribeStream) {
    unsubscribeStream()
  }
  if (pollTimer !== null) {
    window.clearInterval(pollTimer)
  }
})

useHead({
  title: 'POS زنده آشپزخانه | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div>
    <div>
      <Teleport to="#backoffice-header-actions">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="touch-target inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors"
            :class="
              soundEnabled
                ? 'border-[#C81E1E] bg-[#C81E1E] text-white'
                : 'border-[#E5E5E5] bg-white text-[#141414] hover:bg-[#FAF8F5]'
            "
            :aria-pressed="soundEnabled"
            @click="toggleSound"
          >
            <Bell v-if="soundEnabled" class="h-4 w-4" />
            <BellOff v-else class="h-4 w-4" />
            <span>{{ soundEnabled ? 'آژیر فعال است' : 'فعال‌سازی صدای هشدار' }}</span>
          </button>

          <button
            type="button"
            class="touch-target inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#FAF8F5]"
            :aria-pressed="autoRefresh"
            @click="autoRefresh = !autoRefresh"
          >
            <span>{{ autoRefresh ? 'به‌روزرسانی خودکار: روشن' : 'به‌روزرسانی خودکار: مکث' }}</span>
          </button>

          <button
            type="button"
            class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-4 py-2 text-xs font-bold text-white hover:bg-[#991B1B]"
            @click="fetchLiveOrders()"
          >
            <RefreshCw class="h-4 w-4" />
            <span>به‌روزرسانی</span>
          </button>
        </div>
      </Teleport>

      <div class="no-print space-y-6">
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p class="text-xs font-semibold text-[#525252]">کل سفارش‌های فعال</p>
            <p class="mt-1 text-2xl font-extrabold text-[#141414]">{{ toPersianDigits(liveOrders.length) }}</p>
          </div>
          <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p class="text-xs font-semibold text-[#525252]">فیش چاپ‌نشده</p>
            <p class="mt-1 text-2xl font-extrabold" :class="unprintedCount > 0 ? 'text-[#C81E1E]' : 'text-[#1E5E22]'">
              {{ toPersianDigits(unprintedCount) }}
            </p>
          </div>
          <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p class="text-xs font-semibold text-[#525252]">در حال آماده‌سازی</p>
            <p class="mt-1 text-2xl font-extrabold text-[#C2410C]">{{ toPersianDigits(processingCount) }}</p>
          </div>
          <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
            <p class="text-xs font-semibold text-[#525252]">آماده تحویل</p>
            <p class="mt-1 text-2xl font-extrabold text-[#1E5E22]">{{ toPersianDigits(readyCount) }}</p>
          </div>
        </div>

        <p v-if="lastUpdatedAt" class="text-xs text-[#737373]">
          آخرین همگام‌سازی: {{ formatTime(lastUpdatedAt) }}
        </p>

        <div
          v-if="errorMessage"
          role="alert"
          class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-4 text-sm font-medium text-[#C81E1E]"
        >
          {{ errorMessage }}
        </div>

        <div v-if="loading" class="grid gap-5 md:grid-cols-2">
          <AdminCardSkeleton v-for="n in 4" :key="n" :lines="4" />
        </div>

        <div
          v-else-if="liveOrders.length === 0"
          class="rounded-3xl border border-[#E5E5E5] bg-white p-12 text-center shadow-sm"
        >
          <CheckCircle2 class="mx-auto mb-3 h-10 w-10 text-[#1E5E22]" />
          <h2 class="text-lg font-bold text-[#141414]">سفارش فعالی در آشپزخانه نیست</h2>
          <p class="mt-1 text-sm text-[#525252]">به‌محض ثبت و پرداخت سفارش جدید، فیش آن اینجا نمایش داده می‌شود.</p>
        </div>

        <TransitionGroup v-else tag="div" name="list" class="grid gap-5 lg:grid-cols-2">
          <article
            v-for="order in liveOrders"
            :key="order.id"
            class="flex flex-col justify-between rounded-3xl border bg-white p-5 shadow-sm sm:p-6"
            :class="
              !order.is_printed
                ? 'border-[#F59E0B] ring-2 ring-[#F59E0B]/30'
                : isOverdue(order)
                  ? 'border-[#C81E1E]/40'
                  : 'border-[#E5E5E5]'
            "
          >
            <div class="space-y-4">
              <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E5E5] pb-4">
                <div class="flex items-center gap-3">
                  <span class="flex h-12 min-w-12 items-center justify-center rounded-2xl bg-[#C81E1E] px-3 text-lg font-extrabold text-white">
                    #{{ toPersianDigits(order.daily_number ?? order.id) }}
                  </span>
                  <div>
                    <p class="text-sm font-bold text-[#141414]">
                      {{ order.delivery_type === 'DELIVERY' ? 'ارسال با پیک' : 'تحویل حضوری' }}
                    </p>
                    <p dir="ltr" class="text-xs font-semibold text-[#525252]">
                      {{ toPersianDigits(order.customer_phone) }}
                    </p>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    class="rounded-full px-3 py-1 text-xs font-bold"
                    :class="
                      order.status === 'READY'
                        ? 'bg-[#EDF7ED] text-[#1E5E22]'
                        : 'bg-[#FFF7ED] text-[#C2410C]'
                    "
                  >
                    {{ order.status === 'READY' ? 'آماده تحویل' : 'در حال پخت' }}
                  </span>
                  <span
                    v-if="order.cancellation_requested"
                    class="rounded-full bg-[#C81E1E] px-3 py-1 text-xs font-bold text-white"
                  >
                    درخواست لغو مشتری
                  </span>
                  <span
                    v-if="!order.is_printed"
                    class="rounded-full bg-[#FEF2F2] px-3 py-1 text-xs font-bold text-[#C81E1E]"
                  >
                    چاپ‌نشده
                  </span>
                  <span
                    v-if="isOverdue(order)"
                    class="rounded-full bg-[#FEF2F2] px-3 py-1 text-xs font-bold text-[#C81E1E]"
                  >
                    تأخیر زمانی
                  </span>
                </div>
              </div>

              <div
                v-if="order.cancellation_requested"
                role="alert"
                class="rounded-xl border border-[#C81E1E]/40 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#C81E1E] space-y-0.5"
              >
                <p class="font-bold">درخواست لغو توسط مشتری ثبت شده است</p>
                <p v-if="order.cancellation_request_reason">علت: {{ order.cancellation_request_reason }}</p>
              </div>

              <div class="flex flex-wrap items-center gap-4 text-xs text-[#525252]">
                <span class="inline-flex items-center gap-1 font-semibold">
                  <Clock class="h-3.5 w-3.5" />
                  موعد تحویل: {{ formatTime(order.expected_ready_at) }}
                </span>
                <span class="inline-flex items-center gap-1">
                  <Timer class="h-3.5 w-3.5" />
                  زمان پخت: {{ toPersianDigits(order.prep_time_minutes) }} دقیقه
                </span>
                <span class="font-bold text-[#141414]">{{ formatToman(order.total_amount) }}</span>
              </div>

              <p
                v-if="order.delivery_type === 'DELIVERY' && order.delivery_address_snapshot"
                class="flex items-start gap-2 rounded-xl bg-[#F3F1ED] px-3.5 py-2.5 text-xs leading-5 text-[#141414]"
              >
                <MapPin class="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C81E1E]" />
                <span>{{ order.delivery_address_snapshot }}</span>
              </p>

              <div
                v-if="order.notes_to_kitchen"
                class="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-semibold text-[#B45309]"
              >
                توضیح مشتری برای آشپزخانه: {{ order.notes_to_kitchen }}
              </div>

              <div
                v-if="order.customer_notes && order.customer_notes.length > 0"
                class="rounded-xl border border-[#026AA7]/25 bg-[#E1F5FE]/60 px-3.5 py-2.5 text-xs text-[#026AA7] space-y-1"
              >
                <p class="font-bold">یادداشت‌های CRM مشتری:</p>
                <p v-for="(note, idx) in order.customer_notes" :key="`${note.created_at}-${idx}`">
                  • {{ note.text }} ({{ note.author_name || note.author_phone || 'ادمین' }})
                </p>
              </div>

              <ul class="space-y-2 rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-3.5">
                <li v-for="item in order.items" :key="item.id" class="text-sm">
                  <div class="flex items-center justify-between gap-2 font-bold text-[#141414]">
                    <span class="flex flex-wrap items-center gap-1.5">
                      <span>{{ toPersianDigits(item.quantity) }}x {{ item.product_name_snapshot }}</span>
                      <span
                        v-if="item.is_reward_item"
                        class="rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#92400E]"
                      >
                        جایزه اشتراک
                      </span>
                    </span>
                    <span
                      class="text-xs font-semibold"
                      :class="item.is_reward_item ? 'text-[#15803D]' : 'text-[#525252]'"
                    >
                      {{ formatToman(item.line_total) }}
                    </span>
                  </div>
                  <ul v-if="item.addons.length > 0" class="mt-1 space-y-0.5 pe-4 text-xs text-[#525252]">
                    <li v-for="addon in item.addons" :key="addon.addon_id">
                      + {{ toPersianDigits(addon.quantity) }}x {{ addon.addon_name_snapshot }}
                    </li>
                  </ul>
                </li>
                <li
                  v-if="order.reward_title_snapshot"
                  class="flex items-center justify-between border-t border-[#E5E5E5] pt-2 text-xs font-bold text-[#92400E]"
                >
                  <span>جایزه ({{ order.reward_title_snapshot }})</span>
                  <span v-if="order.reward_discount_amount > 0">- {{ formatToman(order.reward_discount_amount) }}</span>
                </li>
              </ul>
            </div>

            <div class="mt-5 space-y-3 border-t border-[#E5E5E5] pt-4">
              <div class="flex flex-wrap items-center gap-2">
                <label :for="`prep-${order.id}`" class="text-xs font-semibold text-[#525252]">
                  تغییر زمان (دقیقه):
                </label>
                <input
                  :id="`prep-${order.id}`"
                  v-model.number="prepInputs[order.id]"
                  type="number"
                  min="1"
                  max="180"
                  dir="ltr"
                  class="w-20 rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-1.5 text-center text-sm font-bold"
                />
                <button
                  type="button"
                  :disabled="busyOrderIds[order.id]"
                  class="touch-target rounded-xl border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#FAF8F5]"
                  @click="handleUpdatePrepTime(order)"
                >
                  ثبت زمان
                </button>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  :disabled="busyOrderIds[order.id]"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-2 text-xs font-bold text-[#141414] hover:bg-[#FAF8F5]"
                  @click="handlePrint(order)"
                >
                  <Printer class="h-3.5 w-3.5" />
                  <span>چاپ فیش</span>
                </button>

                <button
                  v-if="order.status === 'PROCESSING'"
                  type="button"
                  :disabled="busyOrderIds[order.id]"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#C81E1E] px-4 py-2 text-xs font-bold text-white hover:bg-[#991B1B]"
                  @click="handleMarkReady(order)"
                >
                  <span>آماده تحویل</span>
                </button>

                <button
                  type="button"
                  :disabled="busyOrderIds[order.id]"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#EDF7ED] px-4 py-2 text-xs font-bold text-[#1E5E22] hover:bg-[#1E5E22] hover:text-white"
                  @click="handleMarkCompleted(order)"
                >
                  <CheckCircle2 class="h-3.5 w-3.5" />
                  <span>تکمیل سفارش</span>
                </button>

                <button
                  type="button"
                  :disabled="busyOrderIds[order.id]"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#FEF2F2] px-4 py-2 text-xs font-bold text-[#C81E1E] hover:bg-[#C81E1E] hover:text-white"
                  @click="openCancelDialog(order)"
                >
                  <XCircle class="h-3.5 w-3.5" />
                  <span>لغو</span>
                </button>
              </div>
            </div>
          </article>
        </TransitionGroup>
      </div>

      <section v-if="receiptToPrint" class="print-only-receipt hidden p-4 text-xs leading-6">
        <div class="border-b border-dashed border-black pb-2 text-center">
          <p class="text-base font-extrabold">پیتزا پابلو | فیش آشپزخانه</p>
          <p class="text-lg font-extrabold">
            شماره نوبت: #{{ toPersianDigits(receiptToPrint.daily_number ?? receiptToPrint.id) }}
          </p>
          <p>{{ formatDateTime(receiptToPrint.created_at) }}</p>
        </div>
        <div class="space-y-1 border-b border-dashed border-black py-2">
          <p>نوع: {{ receiptToPrint.delivery_type === 'DELIVERY' ? 'ارسال پیک' : 'حضوری' }}</p>
          <p>موبایل مشتری: {{ toPersianDigits(receiptToPrint.customer_phone) }}</p>
          <p v-if="receiptToPrint.delivery_address_snapshot">نشانی: {{ receiptToPrint.delivery_address_snapshot }}</p>
          <p v-if="receiptToPrint.notes_to_kitchen" class="font-bold">
            یادداشت: {{ receiptToPrint.notes_to_kitchen }}
          </p>
        </div>
        <div class="space-y-1 border-b border-dashed border-black py-2">
          <div v-for="item in receiptToPrint.items" :key="item.id">
            <div class="flex justify-between font-bold">
              <span>
                {{ toPersianDigits(item.quantity) }}x {{ item.product_name_snapshot }}
                <template v-if="item.is_reward_item"> [جایزه اشتراک]</template>
              </span>
              <span>{{ formatToman(item.line_total) }}</span>
            </div>
            <div v-for="addon in item.addons" :key="addon.addon_id" class="ps-3">
              + {{ toPersianDigits(addon.quantity) }}x {{ addon.addon_name_snapshot }}
            </div>
          </div>
        </div>
        <div v-if="receiptToPrint.reward_title_snapshot" class="border-b border-dashed border-black py-1.5 text-xs font-bold">
          جایزه ({{ receiptToPrint.reward_title_snapshot }}):
          {{ receiptToPrint.reward_discount_amount > 0 ? `-${formatToman(receiptToPrint.reward_discount_amount)}` : 'اقلام رایگان' }}
        </div>
        <div class="pt-2 text-sm font-extrabold">
          مبلغ کل: {{ formatToman(receiptToPrint.total_amount) }}
        </div>
      </section>
    </div>

    <dialog
      ref="cancelDialogRef"
      closedby="any"
      aria-labelledby="cancel-dialog-title"
      class="modal-top-layer m-auto w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <div class="p-6 sm:p-7">
        <h2 id="cancel-dialog-title" class="text-lg font-extrabold text-[#141414]">
          لغو سفارش #{{ toPersianDigits(orderToCancel?.daily_number ?? orderToCancel?.id) }}
        </h2>
        <p class="mt-2 text-xs leading-6 text-[#525252]">
          با لغو سفارش پرداخت‌شده، وضعیت پرداخت به «در انتظار عودت وجه» منتقل می‌شود.
        </p>

        <form class="mt-4 space-y-4" @submit.prevent="confirmCancelOrder">
          <div>
            <label for="pos-cancel-reason" class="mb-1.5 block text-sm font-semibold text-[#141414]">
              دلیل لغو سفارش
            </label>
            <textarea
              id="pos-cancel-reason"
              v-model="cancelReason"
              v-autogrow
              rows="3"
              placeholder="مثلاً اتمام مواد اولیه یا درخواست مشتری"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-3 text-sm focus:border-[#C81E1E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-border-focus)]"
            />
          </div>
          <div class="flex justify-end gap-2">
            <button
              type="button"
              class="touch-target rounded-full border border-[#E5E5E5] bg-white px-5 py-2 text-sm font-semibold text-[#141414]"
              @click="closeCancelDialog"
            >
              انصراف
            </button>
            <button
              type="submit"
              :disabled="canceling"
              class="touch-target rounded-full bg-[#C81E1E] px-6 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60"
            >
              {{ canceling ? 'در حال لغو...' : 'تأیید لغو سفارش' }}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  </div>
</template>
