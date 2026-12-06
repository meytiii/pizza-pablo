<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { Eye, Printer, Search, Wallet } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import AdminTableSkeleton from '~/components/skeletons/AdminTableSkeleton.vue'
import GooeyLoader from '~/components/ui/GooeyLoader.vue'
import DepotOrderButton from '~/components/ui/DepotOrderButton.vue'
import OrderReceiptPrint from '~/components/backoffice/OrderReceiptPrint.vue'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import { backofficeApi } from '~/api'
import {
  DELIVERY_TYPE_LABELS,
  DELIVERY_TYPE_SHORT_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '~/utils/orderLabels'
import type {
  DeliveryType,
  OrderDetailBackoffice,
  OrderListBackoffice,
  OrderReceipt,
  OrderStatus,
  PaymentBackoffice,
  PaymentMethod,
  PaymentStatus,
} from '~/types'
import { useStaffRole } from '~/composables/useStaffRole'

definePageMeta({
  backoffice: {
    title: 'سفارش‌ها و عودت وجه',
    subtitle: 'جستجو، بررسی تراکنش‌ها و ثبت عودت برای سفارش‌های لغوشده',
  },
})


const { formatDateTime, formatToman, toPersianDigits } = usePersian()
const { canManage } = useStaffRole()

const orders = ref<OrderListBackoffice[]>([])
const totalCount = ref(0)
const loading = ref(true)
const errorMessage = ref('')

const filters = reactive({
  search: '',
  status: '' as OrderStatus | '',
  payment_status: '' as PaymentStatus | '',
  delivery_type: '' as DeliveryType | '',
  payment_method: '' as PaymentMethod | '',
  date_from: '',
  date_to: '',
  limit: 15,
  offset: 0,
})

const statusOptions: Array<{ value: OrderStatus | ''; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'PENDING_PAYMENT', label: 'در انتظار پرداخت' },
  { value: 'PROCESSING', label: 'در حال آماده‌سازی' },
  { value: 'READY', label: 'آماده تحویل' },
  { value: 'COMPLETED', label: 'تکمیل شده' },
  { value: 'CANCELED', label: 'لغو شده' },
]

const paymentStatusOptions: Array<{ value: PaymentStatus | ''; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'UNPAID', label: 'پرداخت‌نشده' },
  { value: 'PAID', label: 'پرداخت‌شده' },
  { value: 'AWAITING_REFUND', label: 'در انتظار عودت' },
  { value: 'REFUNDED', label: 'عودت شده' },
]

const deliveryTypeOptions: Array<{ value: DeliveryType | ''; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'DELIVERY', label: DELIVERY_TYPE_LABELS.DELIVERY },
  { value: 'PICKUP', label: DELIVERY_TYPE_LABELS.PICKUP },
  { value: 'DINE_IN', label: DELIVERY_TYPE_LABELS.DINE_IN },
]

const paymentMethodOptions: Array<{ value: PaymentMethod | ''; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'ONLINE', label: PAYMENT_METHOD_LABELS.ONLINE },
  { value: 'CASH', label: PAYMENT_METHOD_LABELS.CASH },
  { value: 'CARD_POS', label: PAYMENT_METHOD_LABELS.CARD_POS },
]

const detailDialogRef = ref<HTMLDialogElement | null>(null)
const detailOrder = ref<OrderDetailBackoffice | null>(null)
const detailPayments = ref<PaymentBackoffice[]>([])
const detailLoading = ref(false)
const actionBusy = ref(false)
const receiptToPrint = ref<OrderReceipt | null>(null)
const cancelReasonInput = ref('')
const rejectReasonInput = ref('')
const refundForm = reactive({
  card_number: '',
  tracking_code: '',
})

useDialogLightDismiss(detailDialogRef, () => {
  closeDetailDialog()
})

const statusLabels: Record<OrderStatus, string> = ORDER_STATUS_LABELS

const paymentLabels: Record<PaymentStatus, string> = PAYMENT_STATUS_LABELS

const awaitingRefundInPage = computed(
  () => orders.value.filter(o => o.payment_status === 'AWAITING_REFUND').length
)

const totalPages = computed(() => Math.max(1, Math.ceil(totalCount.value / filters.limit)))
const currentPage = computed(() => Math.floor(filters.offset / filters.limit) + 1)

function statusBadgeClass(status: OrderStatus): string {
  if (status === 'COMPLETED' || status === 'READY') return 'bg-[#EDF7ED] text-[#1E5E22]'
  if (status === 'CANCELED') return 'bg-[#FEF2F2] text-[#C81E1E]'
  return 'bg-[#FFF7ED] text-[#C2410C]'
}

function paymentBadgeClass(status: PaymentStatus): string {
  if (status === 'PAID') return 'bg-[#EDF7ED] text-[#1E5E22]'
  if (status === 'AWAITING_REFUND') return 'bg-[#FEF2F2] text-[#C81E1E]'
  if (status === 'REFUNDED') return 'bg-[#E1F5FE] text-[#026AA7]'
  return 'bg-[#FAF8F5] text-[#525252]'
}

async function fetchOrders(resetOffset = false) {
  if (resetOffset) filters.offset = 0
  loading.value = true
  errorMessage.value = ''
  try {
    const res = await backofficeApi.orders.listOrders({
      search: filters.search || undefined,
      status: filters.status || undefined,
      payment_status: filters.payment_status || undefined,
      delivery_type: filters.delivery_type || undefined,
      payment_method: filters.payment_method || undefined,
      date_from: filters.date_from || undefined,
      date_to: filters.date_to ? `${filters.date_to}T23:59:59+03:30` : undefined,
      limit: filters.limit,
      offset: filters.offset,
    })
    orders.value = res.results
    totalCount.value = res.count
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : 'خطا در دریافت لیست سفارش‌ها'
  } finally {
    loading.value = false
  }
}

function filterAwaitingRefund() {
  filters.payment_status = 'AWAITING_REFUND'
  filters.status = ''
  fetchOrders(true)
}

function changePage(nextPage: number) {
  filters.offset = (nextPage - 1) * filters.limit
  fetchOrders(false)
}

async function openOrderDetail(orderId: number) {
  detailLoading.value = true
  detailOrder.value = null
  detailPayments.value = []
  cancelReasonInput.value = ''
  rejectReasonInput.value = ''
  refundForm.card_number = ''
  refundForm.tracking_code = ''
  detailDialogRef.value?.showModal()
  try {
    const [order, payments] = await Promise.all([
      backofficeApi.orders.getOrder(orderId),
      backofficeApi.payments.listOrderPayments(orderId),
    ])
    detailOrder.value = order
    detailPayments.value = payments.results
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در دریافت جزئیات سفارش')
    await closeDetailDialog()
  } finally {
    detailLoading.value = false
  }
}

async function closeDetailDialog() {
  await closeDialogSmoothly(detailDialogRef.value)
  detailOrder.value = null
}

async function refreshDetail(orderId: number) {
  const [order, payments] = await Promise.all([
    backofficeApi.orders.getOrder(orderId),
    backofficeApi.payments.listOrderPayments(orderId),
  ])
  detailOrder.value = order
  detailPayments.value = payments.results
  await fetchOrders(false)
}

const completeButtonRef = ref<{ reset: () => void; settle: () => Promise<void> } | null>(null)

async function handleStatusAction(action: 'ready' | 'complete') {
  if (!detailOrder.value) return
  const orderId = detailOrder.value.id
  actionBusy.value = true
  try {
    if (action === 'ready') {
      await backofficeApi.orders.markReady(orderId)
      toast.success('وضعیت سفارش به آماده تحویل تغییر یافت')
    } else {
      await backofficeApi.orders.markCompleted(orderId)
      await completeButtonRef.value?.settle()
      toast.success('سفارش تکمیل شد')
    }
    await refreshDetail(orderId)
  } catch (err) {
    if (action === 'complete') completeButtonRef.value?.reset()
    toast.error(err instanceof Error ? err.message : 'تغییر وضعیت ناموفق بود')
  } finally {
    actionBusy.value = false
  }
}

async function handleCancelOrder() {
  if (!detailOrder.value) return
  actionBusy.value = true
  try {
    await backofficeApi.orders.cancelOrder(detailOrder.value.id, cancelReasonInput.value.trim())
    toast.success('سفارش لغو شد')
    await refreshDetail(detailOrder.value.id)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'لغو سفارش ناموفق بود')
  } finally {
    actionBusy.value = false
  }
}

async function handleRejectCancellation() {
  if (!detailOrder.value) return
  actionBusy.value = true
  try {
    await backofficeApi.orders.rejectCancellation(
      detailOrder.value.id,
      rejectReasonInput.value.trim()
    )
    toast.success('درخواست لغو مشتری رد شد')
    rejectReasonInput.value = ''
    await refreshDetail(detailOrder.value.id)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'رد درخواست لغو ناموفق بود')
  } finally {
    actionBusy.value = false
  }
}

async function handleRecordRefund() {
  if (!detailOrder.value) return
  actionBusy.value = true
  try {
    await backofficeApi.orders.recordRefund(detailOrder.value.id, {
      card_number: refundForm.card_number.trim(),
      tracking_code: refundForm.tracking_code.trim(),
    })
    toast.success('اطلاعات عودت وجه ثبت شد')
    await refreshDetail(detailOrder.value.id)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ثبت عودت وجه ناموفق بود')
  } finally {
    actionBusy.value = false
  }
}

async function handlePrintReceipt() {
  if (!detailOrder.value) return
  actionBusy.value = true
  try {
    receiptToPrint.value = await backofficeApi.orders.getReceipt(detailOrder.value.id)
    await nextTick()
    window.print()
  } catch (err) {
    receiptToPrint.value = null
    toast.error(err instanceof Error ? err.message : 'دریافت رسید ناموفق بود')
  } finally {
    actionBusy.value = false
  }
}

onMounted(() => {
  fetchOrders(true)
})

useHead({
  title: 'سفارش‌ها و عودت | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div>
    <div>
      <div class="space-y-6">
        <div
          v-if="awaitingRefundInPage > 0"
          class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-4"
        >
          <div class="flex items-center gap-2 text-sm font-bold text-[#C81E1E]">
            <Wallet class="h-5 w-5" />
            <span>{{ toPersianDigits(awaitingRefundInPage) }} سفارش در این صفحه در انتظار ثبت عودت وجه است.</span>
          </div>
          <button
            type="button"
            class="touch-target rounded-full bg-[#C81E1E] px-4 py-1.5 text-xs font-bold text-white hover:opacity-90"
            @click="filterAwaitingRefund"
          >
            نمایش در انتظار عودت‌ها
          </button>
        </div>

        <form
          class="grid gap-3 rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
          @submit.prevent="fetchOrders(true)"
        >
          <div class="sm:col-span-2">
            <label for="ord-search" class="mb-1 block text-xs font-semibold text-[#525252]">جستجو</label>
            <div class="relative">
              <input
                id="ord-search"
                v-model="filters.search"
                type="search"
                placeholder="کد سفارش، کد اشتراک VIP، موبایل، نام یا مهمان"
                class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] py-2.5 ps-3 pe-9 text-sm"
              />
              <Search class="pointer-events-none absolute top-3 end-3 h-4 w-4 text-[#525252]" />
            </div>
          </div>

          <div>
            <label for="ord-status" class="mb-1 block text-xs font-semibold text-[#525252]">وضعیت سفارش</label>
            <AnimatedDropdown
              id="ord-status"
              v-model="filters.status"
              :options="statusOptions"
              label="وضعیت سفارش"
              variant="soft"
              block
              class="py-2.5"
              @change="fetchOrders(true)"
            />
          </div>

          <div>
            <label for="ord-pay" class="mb-1 block text-xs font-semibold text-[#525252]">وضعیت پرداخت</label>
            <AnimatedDropdown
              id="ord-pay"
              v-model="filters.payment_status"
              :options="paymentStatusOptions"
              label="وضعیت پرداخت"
              variant="soft"
              block
              class="py-2.5"
              @change="fetchOrders(true)"
            />
          </div>

          <div>
            <label for="ord-deliv" class="mb-1 block text-xs font-semibold text-[#525252]">نحوه تحویل</label>
            <AnimatedDropdown
              id="ord-deliv"
              v-model="filters.delivery_type"
              :options="deliveryTypeOptions"
              label="نحوه تحویل"
              variant="soft"
              block
              class="py-2.5"
              @change="fetchOrders(true)"
            />
          </div>

          <div>
            <label for="ord-pay-method" class="mb-1 block text-xs font-semibold text-[#525252]">روش پرداخت</label>
            <AnimatedDropdown
              id="ord-pay-method"
              v-model="filters.payment_method"
              :options="paymentMethodOptions"
              label="روش پرداخت"
              variant="soft"
              block
              class="py-2.5"
              @change="fetchOrders(true)"
            />
          </div>

          <div class="flex items-end">
            <button
              type="submit"
              class="touch-target w-full rounded-xl bg-[#C81E1E] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#991B1B]"
            >
              اعمال فیلتر
            </button>
          </div>
        </form>

        <div
          v-if="errorMessage"
          role="alert"
          class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-4 text-sm font-medium text-[#C81E1E]"
        >
          {{ errorMessage }}
        </div>

        <div class="rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm sm:p-6">
          <AdminTableSkeleton v-if="loading" :rows="5" flush label="در حال دریافت سفارش‌ها" />

          <p v-else-if="orders.length === 0" class="py-10 text-center text-sm text-[#525252]">
            سفارشی با فیلترهای انتخابی یافت نشد.
          </p>

          <div v-else class="table-wrapper">
            <table class="responsive-admin-table w-full border-collapse text-sm">
              <caption class="visually-hidden">فهرست سفارش‌های ثبت‌شده در سیستم</caption>
              <thead>
                <tr class="border-b border-[#E5E5E5] text-start text-xs font-bold text-[#525252]">
                  <th scope="col" class="px-3 py-3 text-start">شناسه / نوبت</th>
                  <th scope="col" class="px-3 py-3 text-start">مشتری</th>
                  <th scope="col" class="px-3 py-3 text-start">تحویل</th>
                  <th scope="col" class="px-3 py-3 text-start">روش پرداخت</th>
                  <th scope="col" class="px-3 py-3 text-start">مبلغ</th>
                  <th scope="col" class="px-3 py-3 text-start">وضعیت</th>
                  <th scope="col" class="px-3 py-3 text-start">پرداخت</th>
                  <th scope="col" class="px-3 py-3 text-start">تاریخ</th>
                  <th scope="col" class="px-3 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[#E5E5E5]">
                <tr v-for="ord in orders" :key="ord.id" class="hover:bg-[#F3F1ED]">
                  <td data-label="شناسه" class="px-3 py-3 font-bold text-[#141414]">
                    #{{ toPersianDigits(ord.id) }}
                    <span v-if="ord.daily_number" class="me-1 rounded-md bg-[#FAF8F5] px-1.5 py-0.5 text-xs">
                      نوبت {{ toPersianDigits(ord.daily_number) }}
                    </span>
                  </td>
                  <td data-label="مشتری" class="px-3 py-3">
                    <p class="flex flex-wrap items-center gap-1.5 font-semibold text-[#141414]">
                      <span>{{ ord.customer_name || 'مشتری مهمان' }}</span>
                      <span
                        v-if="!ord.customer_full_name && ord.customer_phone"
                        class="rounded-full bg-[#F3F1ED] px-2 py-0.5 text-[10px] font-bold text-[#525252]"
                      >
                        مهمان
                      </span>
                    </p>
                    <p dir="ltr" class="text-xs text-[#525252]">{{ toPersianDigits(ord.customer_phone) }}</p>
                  </td>
                  <td data-label="تحویل" class="px-3 py-3 text-xs font-semibold">
                    {{ DELIVERY_TYPE_SHORT_LABELS[ord.delivery_type] }}
                  </td>
                  <td data-label="روش پرداخت" class="px-3 py-3 text-xs font-semibold">
                    {{ PAYMENT_METHOD_LABELS[ord.payment_method] }}
                  </td>
                  <td data-label="مبلغ" class="px-3 py-3 font-bold text-[#C81E1E]">
                    {{ formatToman(ord.total_amount) }}
                  </td>
                  <td data-label="وضعیت" class="px-3 py-3">
                    <span class="inline-block rounded-full px-2.5 py-1 text-xs font-bold" :class="statusBadgeClass(ord.status)">
                      {{ statusLabels[ord.status] }}
                    </span>
                  </td>
                  <td data-label="پرداخت" class="px-3 py-3">
                    <span class="inline-block rounded-full px-2.5 py-1 text-xs font-bold" :class="paymentBadgeClass(ord.payment_status)">
                      {{ paymentLabels[ord.payment_status] }}
                    </span>
                  </td>
                  <td data-label="تاریخ" class="px-3 py-3 text-xs text-[#525252]">
                    {{ formatDateTime(ord.created_at) }}
                  </td>
                  <td data-label="عملیات" class="px-3 py-3">
                    <button
                      type="button"
                      class="touch-target inline-flex items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-xs font-bold text-[#C81E1E] hover:bg-[#FAF8F5]"
                      @click="openOrderDetail(ord.id)"
                    >
                      <Eye class="h-3.5 w-3.5" />
                      <span>جزئیات</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div
            v-if="totalCount > filters.limit"
            class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E5E5] pt-4 text-xs"
          >
            <p class="text-[#525252]">
              نمایش صفحه {{ toPersianDigits(currentPage) }} از {{ toPersianDigits(totalPages) }}
              (مجموع {{ toPersianDigits(totalCount) }} سفارش)
            </p>
            <div class="flex items-center gap-2">
              <button
                type="button"
                :disabled="currentPage <= 1"
                class="touch-target rounded-full border border-[#E5E5E5] bg-white px-4 py-1.5 font-semibold disabled:opacity-50"
                @click="changePage(currentPage - 1)"
              >
                قبلی
              </button>
              <button
                type="button"
                :disabled="currentPage >= totalPages"
                class="touch-target rounded-full border border-[#E5E5E5] bg-white px-4 py-1.5 font-semibold disabled:opacity-50"
                @click="changePage(currentPage + 1)"
              >
                بعدی
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <dialog
      ref="detailDialogRef"
      closedby="any"
      aria-labelledby="order-detail-title"
      class="modal-top-layer m-auto w-full max-w-2xl rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <div class="max-h-[90vh] overflow-y-auto p-6 sm:p-8">
        <div class="mb-5 flex items-center justify-between gap-4 border-b border-[#E5E5E5] pb-4">
          <h2 id="order-detail-title" class="text-xl font-extrabold text-[#141414]">
            جزئیات سفارش #{{ toPersianDigits(detailOrder?.id) }}
          </h2>
          <div class="flex items-center gap-2">
            <button
              type="button"
              :disabled="actionBusy"
              class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-1.5 text-xs font-bold text-[#141414] hover:bg-[#FAF8F5] disabled:opacity-60"
              @click="handlePrintReceipt"
            >
              <Printer class="h-3.5 w-3.5" />
              <span>چاپ رسید دوقلو</span>
            </button>
            <button
              type="button"
              class="touch-target rounded-full px-3 py-1.5 text-sm font-semibold text-[#525252] hover:bg-[#FAF8F5]"
              @click="closeDetailDialog"
            >
              بستن
            </button>
          </div>
        </div>

        <div
          v-if="detailLoading"
          class="flex min-h-[14rem] items-center justify-center"
          aria-busy="true"
          aria-label="در حال دریافت جزئیات سفارش"
        >
          <GooeyLoader size="md" />
        </div>

        <div v-else-if="detailOrder" class="space-y-6 text-sm">
          <div class="grid gap-4 rounded-2xl bg-[#F3F1ED] p-4 sm:grid-cols-3">
            <div>
              <p class="text-xs text-[#525252]">مشتری</p>
              <p class="mt-0.5 font-bold">{{ detailOrder.customer_name || 'مشتری مهمان' }}</p>
              <p dir="ltr" class="text-xs font-semibold text-[#525252]">
                {{ toPersianDigits(detailOrder.customer_phone) }}
              </p>
              <p v-if="!detailOrder.customer" class="mt-1 text-[11px] text-[#737373]">
                سفارش مهمان بدون حساب کاربری
              </p>
            </div>
            <div>
              <p class="text-xs text-[#525252]">تحویل</p>
              <p class="mt-0.5 font-bold">{{ DELIVERY_TYPE_LABELS[detailOrder.delivery_type] }}</p>
              <p v-if="detailOrder.delivery_address_snapshot" class="mt-1 text-xs leading-5 text-[#525252]">
                {{ detailOrder.delivery_address_snapshot }}
              </p>
            </div>
            <div>
              <p class="text-xs text-[#525252]">روش پرداخت</p>
              <p class="mt-0.5 font-bold">{{ PAYMENT_METHOD_LABELS[detailOrder.payment_method] }}</p>
              <p v-if="detailOrder.created_by_staff_phone" class="mt-1 text-xs text-[#525252]">
                ثبت توسط صندوق
                <span dir="ltr" class="font-semibold">{{ toPersianDigits(detailOrder.created_by_staff_phone) }}</span>
              </p>
            </div>
          </div>

          <div class="space-y-2">
            <h3 class="font-bold text-[#141414]">اقلام سفارش</h3>
            <ul class="divide-y divide-[#E5E5E5] rounded-2xl border border-[#E5E5E5] bg-white px-4">
              <li v-for="item in detailOrder.items" :key="item.id" class="py-3">
                <div class="flex justify-between font-bold">
                  <span class="flex flex-wrap items-center gap-2">
                    <span>{{ toPersianDigits(item.quantity) }}x {{ item.product_name_snapshot }}</span>
                    <span
                      v-if="item.is_reward_item"
                      class="rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#92400E]"
                    >
                      جایزه اشتراک
                    </span>
                  </span>
                  <span :class="item.is_reward_item ? 'text-[#15803D]' : ''">{{ formatToman(item.line_total) }}</span>
                </div>
                <p v-for="addon in item.addons" :key="addon.addon_id" class="mt-0.5 ps-3 text-xs text-[#525252]">
                  + {{ toPersianDigits(addon.quantity) }}x {{ addon.addon_name_snapshot }} ({{ formatToman(addon.line_total) }})
                </p>
              </li>
            </ul>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[#525252]">
              <span>جمع غذاها: {{ formatToman(detailOrder.subtotal) }}</span>
              <span>بسته‌بندی: {{ formatToman(detailOrder.packaging_fee) }}</span>
              <span>هزینه ارسال: {{ formatToman(detailOrder.delivery_fee) }}</span>
              <span v-if="detailOrder.discount_amount > 0" class="font-bold text-[#1E5E22]">
                تخفیف (<bdi dir="ltr">{{ detailOrder.promo_code_snapshot }}</bdi>): - {{ formatToman(detailOrder.discount_amount) }}
              </span>
              <span
                v-if="(detailOrder.reward_discount_amount ?? 0) > 0 || detailOrder.reward_title_snapshot"
                class="font-bold text-[#92400E]"
              >
                جایزه ({{ detailOrder.reward_title_snapshot || 'باشگاه مشتریان' }})<template v-if="(detailOrder.reward_discount_amount ?? 0) > 0">: - {{ formatToman(detailOrder.reward_discount_amount!) }}</template>
              </span>
              <span class="text-sm font-extrabold text-[#C81E1E]">مبلغ کل: {{ formatToman(detailOrder.total_amount) }}</span>
            </div>
          </div>

          <div
            v-if="detailOrder.cancellation_requested && detailOrder.status !== 'CANCELED'"
            role="alert"
            class="rounded-2xl border border-[#F59E0B]/50 bg-[#FFF7ED] p-4 text-xs space-y-1 text-[#C2410C]"
          >
            <p class="font-bold">درخواست لغو توسط مشتری ثبت شده است</p>
            <p v-if="detailOrder.cancellation_request_reason">
              دلیل مشتری: {{ detailOrder.cancellation_request_reason }}
            </p>
            <p v-if="detailOrder.cancellation_requested_at">
              زمان ثبت درخواست: {{ formatDateTime(detailOrder.cancellation_requested_at) }}
            </p>
            <div
              v-if="detailOrder.payment_status === 'PAID' && (detailOrder.status === 'PROCESSING' || detailOrder.status === 'READY')"
              class="flex flex-wrap items-center gap-2 pt-2"
            >
              <label for="detail-reject-reason" class="visually-hidden">دلیل رد درخواست لغو</label>
              <input
                id="detail-reject-reason"
                v-model="rejectReasonInput"
                type="text"
                maxlength="255"
                placeholder="دلیل رد درخواست لغو..."
                class="flex-1 rounded-xl border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414]"
              />
              <button
                type="button"
                :disabled="actionBusy"
                class="touch-target rounded-full bg-[#C81E1E] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                @click="handleRejectCancellation"
              >
                رد درخواست لغو
              </button>
            </div>
          </div>

          <div
            v-if="detailOrder.cancellation_rejected"
            role="status"
            class="rounded-2xl border border-[#C81E1E]/30 bg-[#FEF2F2] p-4 text-xs space-y-1 text-[#C81E1E]"
          >
            <p class="font-bold">درخواست لغو مشتری رد شده است</p>
            <p v-if="detailOrder.cancellation_rejection_reason">
              دلیل رد: {{ detailOrder.cancellation_rejection_reason }}
            </p>
            <p class="text-[#737373]">این سفارش قابل لغو مجدد توسط مشتری نیست.</p>
          </div>

          <div v-if="detailOrder.customer_notes && detailOrder.customer_notes.length > 0" class="space-y-2">
            <h3 class="font-bold text-[#141414]">یادداشت‌های CRM مشتری</h3>
            <ul class="space-y-2">
              <li
                v-for="(note, idx) in detailOrder.customer_notes"
                :key="`${note.created_at}-${idx}`"
                class="rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-2.5 text-xs space-y-1"
              >
                <p class="font-medium text-[#141414]">{{ note.text }}</p>
                <p class="text-[11px] text-[#737373]">
                  ثبت توسط {{ note.author_name || note.author_phone || 'ادمین' }} در {{ formatDateTime(note.created_at) }}
                </p>
              </li>
            </ul>
          </div>

          <div v-if="detailPayments.length > 0" class="space-y-2">
            <h3 class="font-bold text-[#141414]">تراکنش‌های درگاه پرداخت</h3>
            <div class="space-y-2">
              <div
                v-for="pay in detailPayments"
                :key="pay.id"
                class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-2.5 text-xs"
              >
                <span class="font-mono">Authority: {{ pay.authority }}</span>
                <span v-if="pay.ref_id" class="font-bold">کد پیگیری: {{ toPersianDigits(pay.ref_id) }}</span>
                <span class="font-bold text-[#C81E1E]">{{ pay.status }}</span>
              </div>
            </div>
          </div>

          <div
            v-if="detailOrder.status === 'CANCELED' && detailOrder.cancellation_reason"
            class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-4 text-xs text-[#C81E1E]"
          >
            دلیل لغو: {{ detailOrder.cancellation_reason }}
          </div>

          <div
            v-if="detailOrder.payment_status === 'AWAITING_REFUND' && canManage"
            class="space-y-3 rounded-2xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-4"
          >
            <h3 class="font-bold text-[#B45309]">ثبت عودت وجه دستی (کارت به کارت)</h3>
            <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="handleRecordRefund">
              <div>
                <label for="refund-card" class="mb-1 block text-xs font-semibold">شماره کارت مقصد *</label>
                <input
                  id="refund-card"
                  v-model="refundForm.card_number"
                  type="text"
                  maxlength="32"
                  dir="ltr"
                  required
                  placeholder="6037-9975-xxxx-xxxx"
                  class="w-full rounded-xl border border-[#E5E5E5] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label for="refund-trace" class="mb-1 block text-xs font-semibold">کد پیگیری انتقال *</label>
                <input
                  id="refund-trace"
                  v-model="refundForm.tracking_code"
                  type="text"
                  maxlength="64"
                  dir="ltr"
                  required
                  placeholder="TR-998811"
                  class="w-full rounded-xl border border-[#E5E5E5] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div class="sm:col-span-2">
                <button
                  type="submit"
                  :disabled="actionBusy"
                  class="touch-target rounded-full bg-[#C81E1E] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#991B1B]"
                >
                  ثبت نهایی عودت وجه
                </button>
              </div>
            </form>
          </div>

          <div
            v-else-if="detailOrder.payment_status === 'REFUNDED'"
            class="rounded-2xl border border-[#026AA7]/25 bg-[#E1F5FE] p-4 text-xs text-[#026AA7]"
          >
            عودت وجه به شماره کارت <span dir="ltr" class="font-mono font-bold">{{ detailOrder.refund_card_number }}</span>
            با کد پیگیری <span dir="ltr" class="font-mono font-bold">{{ detailOrder.refund_tracking_code }}</span>
            ثبت شده است.
          </div>

          <div
            v-if="detailOrder.status === 'PROCESSING' || detailOrder.status === 'READY'"
            class="space-y-3 border-t border-[#E5E5E5] pt-4"
          >
            <div class="flex flex-wrap gap-2">
              <button
                v-if="detailOrder.status === 'PROCESSING'"
                type="button"
                :disabled="actionBusy"
                class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-xs font-bold text-white"
                @click="handleStatusAction('ready')"
              >
                علامت‌گذاری به عنوان آماده تحویل
              </button>
              <div class="w-full sm:w-60">
                <DepotOrderButton
                  ref="completeButtonRef"
                  size="sm"
                  label="تکمیل سفارش"
                  done-label="سفارش تکمیل شد"
                  done-message="سفارش تکمیل و تحویل شد."
                  running-message="در حال تکمیل سفارش…"
                  :disabled="actionBusy"
                  @press="handleStatusAction('complete')"
                />
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <label for="detail-cancel-reason" class="visually-hidden">دلیل لغو سفارش</label>
              <input
                id="detail-cancel-reason"
                v-model="cancelReasonInput"
                type="text"
                placeholder="دلیل لغو سفارش..."
                class="flex-1 rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-xs"
              />
              <button
                type="button"
                :disabled="actionBusy"
                class="touch-target rounded-full bg-[#FEF2F2] px-4 py-2 text-xs font-bold text-[#C81E1E]"
                @click="handleCancelOrder"
              >
                لغو سفارش
              </button>
            </div>
          </div>
        </div>
      </div>
    </dialog>

    <OrderReceiptPrint :receipt="receiptToPrint" />
  </div>
</template>

<style scoped>
@container (width < 46rem) {
  .responsive-admin-table thead {
    display: none;
  }

  .responsive-admin-table tr {
    display: block;
    margin-bottom: 1rem;
    border: 1px solid #E5E5E5;
    border-radius: 1rem;
    padding: 0.75rem 1rem;
  }

  .responsive-admin-table td {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.375rem 0;
    border-bottom: 1px solid #FAF8F5;
  }

  .responsive-admin-table td:last-child {
    border-bottom: none;
  }

  .responsive-admin-table td::before {
    content: attr(data-label);
    font-weight: 700;
    font-size: 0.75rem;
    color: #525252;
  }
}
</style>
