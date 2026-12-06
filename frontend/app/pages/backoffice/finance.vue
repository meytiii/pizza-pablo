<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Download,
  History,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { downloadCsvFile } from '~/composables/useCsvDownload'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import DatePicker from '~/components/ui/DatePicker.vue'
import AdminCardSkeleton from '~/components/skeletons/AdminCardSkeleton.vue'
import AdminStatsSkeleton from '~/components/skeletons/AdminStatsSkeleton.vue'
import { backofficeApi } from '~/api'
import { useBackofficeStore } from '~/stores/backoffice'
import { EXPENSE_CATEGORY_LABELS } from '~/utils/financeLabels'
import { PAYMENT_METHOD_LABELS } from '~/utils/orderLabels'
import type {
  AnalyticsPeriod,
  CashShiftAdmin,
  DailyReconciliationResponse,
  ExpenseCategory,
  PaymentMethod,
  ProfitLossResponse,
  ProfitLossSeriesGranularity,
  ProfitLossSeriesPeriod,
  ProfitLossSeriesResponse,
} from '~/types'

definePageMeta({
  backoffice: {
    title: 'گزارش‌های مالی',
    subtitle: 'تسویه روزانه صندوق، سود و زیان دوره‌ای و روند فروش',
  },
})


const { formatToman, formatSignedToman, formatDateTime, toPersianDigits } = usePersian()
const backofficeStore = useBackofficeStore()

const todayIso = new Date().toISOString().slice(0, 10)
const weekAgoIso = (() => {
  const dt = new Date()
  dt.setUTCDate(dt.getUTCDate() - 6)
  return dt.toISOString().slice(0, 10)
})()

type FinanceTab = 'reconciliation' | 'profit-loss' | 'series' | 'shifts'

const activeTab = ref<FinanceTab>('reconciliation')
const tabOptions: Array<{ value: FinanceTab; label: string }> = [
  { value: 'reconciliation', label: 'تسویه روزانه' },
  { value: 'profit-loss', label: 'سود و زیان دوره' },
  { value: 'series', label: 'روند زمانی' },
  { value: 'shifts', label: 'تاریخ صندوق' },
]

const reconciliationDate = ref(todayIso)
const reconciliation = ref<DailyReconciliationResponse | null>(null)
const reconciliationLoading = ref(true)

const period = ref<AnalyticsPeriod>('7d')
const profitDateFrom = ref(weekAgoIso)
const profitDateTo = ref(todayIso)
const profitLoss = ref<ProfitLossResponse | null>(null)
const profitLoading = ref(true)

const periodOptions: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: 'today', label: 'امروز' },
  { value: '7d', label: '۷ روز گذشته' },
  { value: '30d', label: '۳۰ روز گذشته' },
  { value: 'custom', label: 'بازه دلخواه' },
]

const granularity = ref<ProfitLossSeriesGranularity>('monthly')
const months = ref(6)
const seriesPeriod = ref<ProfitLossSeriesPeriod>('30d')
const seriesDateFrom = ref(weekAgoIso)
const seriesDateTo = ref(todayIso)
const series = ref<ProfitLossSeriesResponse | null>(null)
const seriesLoading = ref(true)

const exporting = ref<'orders' | 'expenses' | null>(null)

const granularityOptions = [
  { value: 'monthly', label: 'ماهانه' },
  { value: 'daily', label: 'روزانه' },
]

const monthsOptions = [
  { value: 3, label: '۳ ماه' },
  { value: 6, label: '۶ ماه' },
  { value: 12, label: '۱۲ ماه' },
  { value: 24, label: '۲۴ ماه' },
]

const seriesPeriodOptions: Array<{ value: ProfitLossSeriesPeriod; label: string }> = [
  { value: '7d', label: '۷ روز' },
  { value: '30d', label: '۳۰ روز' },
  { value: 'custom', label: 'بازه دلخواه' },
]

const paymentMethods = computed<PaymentMethod[]>(() => ['ONLINE', 'CASH', 'CARD_POS'])

const expenseCategories = computed<ExpenseCategory[]>(
  () => Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]
)

const maxSeriesProfit = computed(() => {
  if (!series.value) return 1
  return Math.max(1, ...series.value.series.map(point => Math.abs(point.net_profit)))
})

function seriesBarWidth(value: number): string {
  return `${Math.round((Math.abs(value) / maxSeriesProfit.value) * 100)}%`
}

async function loadReconciliation() {
  reconciliationLoading.value = true
  try {
    reconciliation.value = await backofficeApi.reports.getDailyReconciliation(
      reconciliationDate.value
    )
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت گزارش تسویه ناموفق بود')
  } finally {
    reconciliationLoading.value = false
  }
}

async function loadProfitLoss() {
  profitLoading.value = true
  try {
    profitLoss.value = await backofficeApi.reports.getProfitLoss({
      period: period.value,
      ...(period.value === 'custom'
        ? { date_from: profitDateFrom.value, date_to: profitDateTo.value }
        : {}),
    })
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت گزارش سود و زیان ناموفق بود')
  } finally {
    profitLoading.value = false
  }
}

async function loadSeries() {
  seriesLoading.value = true
  try {
    series.value = await backofficeApi.reports.getProfitLossSeries(
      granularity.value === 'monthly'
        ? { granularity: 'monthly', months: months.value }
        : {
            granularity: 'daily',
            period: seriesPeriod.value,
            ...(seriesPeriod.value === 'custom'
              ? { date_from: seriesDateFrom.value, date_to: seriesDateTo.value }
              : {}),
          }
    )
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت روند سود و زیان ناموفق بود')
  } finally {
    seriesLoading.value = false
  }
}

async function loadAll() {
  await Promise.all([loadReconciliation(), loadProfitLoss(), loadSeries(), loadShifts()])
}

const shifts = ref<CashShiftAdmin[]>([])
const shiftsCount = ref(0)
const shiftsLoading = ref(true)

async function loadShifts() {
  shiftsLoading.value = true
  try {
    const res = await backofficeApi.shifts.list({ limit: 20 })
    shifts.value = res.results
    shiftsCount.value = res.count
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت تاریخ صندوق ناموفق بود')
  } finally {
    shiftsLoading.value = false
  }
}

async function selectPeriod(nextPeriod: AnalyticsPeriod) {
  period.value = nextPeriod
  if (nextPeriod !== 'custom') {
    await loadProfitLoss()
  }
}

async function selectGranularity(value: string | number | null | undefined) {
  granularity.value = value === 'daily' ? 'daily' : 'monthly'
  await loadSeries()
}

async function selectSeriesPeriod(nextPeriod: ProfitLossSeriesPeriod) {
  seriesPeriod.value = nextPeriod
  if (nextPeriod !== 'custom') {
    await loadSeries()
  }
}

async function exportOrders() {
  exporting.value = 'orders'
  try {
    const file = await backofficeApi.reports.exportOrdersCsv({
      date_from: profitLoss.value?.date_from,
      date_to: profitLoss.value?.date_to,
    })
    downloadCsvFile(file)
    toast.success('خروجی سفارش‌ها آماده شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تهیه خروجی سفارش‌ها ناموفق بود')
  } finally {
    exporting.value = null
  }
}

async function exportExpenses() {
  exporting.value = 'expenses'
  try {
    const file = await backofficeApi.reports.exportExpensesCsv({
      date_from: profitLoss.value?.date_from,
      date_to: profitLoss.value?.date_to,
    })
    downloadCsvFile(file)
    toast.success('خروجی هزینه‌ها آماده شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تهیه خروجی هزینه‌ها ناموفق بود')
  } finally {
    exporting.value = null
  }
}

onMounted(async () => {
  await backofficeStore.hydrateSession()
  if (!backofficeStore.isManager) {
    reconciliationLoading.value = false
    profitLoading.value = false
    seriesLoading.value = false
    shiftsLoading.value = false
    return
  }
  await loadAll()
})

useHead({
  title: 'گزارش‌های مالی | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div>
    <div
      v-if="!backofficeStore.isManager"
      role="alert"
      class="rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center"
    >
      <ShieldCheck class="mx-auto mb-3 h-8 w-8 text-[#C81E1E]" />
      <p class="text-base font-bold text-[#141414]">دسترسی محدود</p>
      <p class="mt-1 text-sm text-[#525252]">
        گزارش‌های مالی فقط برای نقش «مدیر کل» قابل مشاهده است.
      </p>
    </div>

    <template v-else>
      <Teleport defer to="#backoffice-header-actions">
        <button
          type="button"
          class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#991B1B]"
          @click="loadAll"
        >
          <RefreshCw class="h-4 w-4" />
          <span>بروزرسانی گزارش‌ها</span>
        </button>
      </Teleport>

      <div class="space-y-6">
        <div class="flex flex-wrap items-center gap-2 rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm">
          <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="نوع گزارش">
            <button
              v-for="tab in tabOptions"
              :key="tab.value"
              type="button"
              role="tab"
              :aria-selected="activeTab === tab.value"
              class="touch-target rounded-full px-4 py-2 text-xs font-bold transition-colors"
              :class="
                activeTab === tab.value
                  ? 'bg-[#C81E1E] text-white'
                  : 'border border-[#E5E5E5] bg-[#F3F1ED] text-[#141414] hover:bg-[#FAF8F5]'
              "
              @click="activeTab = tab.value"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <template v-if="activeTab === 'reconciliation'">
          <div class="flex flex-wrap items-end gap-3 rounded-3xl border border-[#E5E5E5] bg-white p-4">
            <div class="w-44">
              <DatePicker
                id="rec-date"
                v-model="reconciliationDate"
                label="تاریخ تسویه"
                size="sm"
                :max="todayIso"
                :clearable="false"
              />
            </div>
            <button
              type="button"
              class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-xs font-bold text-white hover:bg-[#991B1B]"
              @click="loadReconciliation"
            >
              اعمال تاریخ
            </button>
          </div>

          <div v-if="reconciliationLoading" class="space-y-4">
            <AdminStatsSkeleton :count="4" />
            <AdminCardSkeleton />
          </div>

          <template v-else-if="reconciliation">
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">وصول امروز</p>
                <p class="mt-2 text-xl font-extrabold text-[#141414]">
                  {{ formatToman(reconciliation.collected_today_amount) }}
                </p>
                <p class="mt-1 text-[11px] text-[#525252]">
                  {{ toPersianDigits(reconciliation.collected_today_count) }} سفارش پرداخت‌شده
                </p>
              </div>

              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">بازپرداخت امروز</p>
                <p class="mt-2 text-xl font-extrabold text-[#C81E1E]">
                  {{ formatToman(reconciliation.refunded_today_amount) }}
                </p>
                <p class="mt-1 text-[11px] text-[#525252]">
                  {{ toPersianDigits(reconciliation.refunded_today_count) }} سفارش
                </p>
              </div>

              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">هزینه‌های امروز</p>
                <p class="mt-2 text-xl font-extrabold text-[#141414]">
                  {{ formatToman(reconciliation.expenses_today_amount) }}
                </p>
                <p class="mt-1 text-[11px] text-[#525252]">
                  {{ toPersianDigits(reconciliation.expenses_today_count) }} رکورد
                </p>
              </div>

              <div
                class="rounded-3xl border p-5 shadow-sm"
                :class="
                  reconciliation.net_operating_balance < 0
                    ? 'border-[#C81E1E]/30 bg-[#FEF2F2]'
                    : 'border-[#1E5E22]/25 bg-[#EDF7ED]'
                "
              >
                <p class="text-xs font-semibold text-[#525252]">موجودی عملیاتی</p>
                <p
                  class="mt-2 text-xl font-extrabold"
                  :class="
                    reconciliation.net_operating_balance < 0 ? 'text-[#C81E1E]' : 'text-[#1E5E22]'
                  "
                >
                  {{ formatSignedToman(reconciliation.net_operating_balance) }}
                </p>
                <p class="mt-1 text-[11px] text-[#525252]">وصول منهای بازپرداخت و هزینه</p>
              </div>
            </div>

            <div class="grid gap-6 lg:grid-cols-2">
              <section class="space-y-3 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
                <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                  <Wallet class="h-4 w-4 text-[#C81E1E]" />
                  <span>تفکیک روش پرداخت</span>
                </h2>
                <ul class="divide-y divide-[#E5E5E5] text-sm">
                  <li
                    v-for="method in paymentMethods"
                    :key="method"
                    class="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <p class="font-bold text-[#141414]">{{ PAYMENT_METHOD_LABELS[method] }}</p>
                      <p class="text-xs text-[#525252]">
                        {{ toPersianDigits(reconciliation.by_payment_method[method].count) }} سفارش
                      </p>
                    </div>
                    <span class="text-xs font-extrabold text-[#C81E1E]">
                      {{ formatToman(reconciliation.by_payment_method[method].amount) }}
                    </span>
                  </li>
                </ul>
              </section>

              <section class="space-y-3 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
                <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                  <Banknote class="h-4 w-4 text-[#C81E1E]" />
                  <span>ترکیب وصول</span>
                </h2>
                <ul class="divide-y divide-[#E5E5E5] text-sm">
                  <li class="flex items-center justify-between gap-3 py-2">
                    <span class="text-[#525252]">مبلغ اقلام</span>
                    <span class="font-bold text-[#141414]">
                      {{ formatToman(reconciliation.collected_breakdown.subtotal) }}
                    </span>
                  </li>
                  <li class="flex items-center justify-between gap-3 py-2">
                    <span class="text-[#525252]">هزینه ارسال</span>
                    <span class="font-bold text-[#141414]">
                      {{ formatToman(reconciliation.collected_breakdown.delivery_fee) }}
                    </span>
                  </li>
                  <li class="flex items-center justify-between gap-3 py-2">
                    <span class="text-[#525252]">بسته‌بندی</span>
                    <span class="font-bold text-[#141414]">
                      {{ formatToman(reconciliation.collected_breakdown.packaging_fee) }}
                    </span>
                  </li>
                  <li class="flex items-center justify-between gap-3 py-2">
                    <span class="text-[#525252]">تخفیف کد</span>
                    <span class="font-bold text-[#1E5E22]">
                      {{ formatToman(reconciliation.collected_breakdown.promo_discount) }}
                    </span>
                  </li>
                  <li class="flex items-center justify-between gap-3 py-2">
                    <span class="text-[#525252]">تخفیف جایزه</span>
                    <span class="font-bold text-[#1E5E22]">
                      {{ formatToman(reconciliation.collected_breakdown.reward_discount) }}
                    </span>
                  </li>
                </ul>
              </section>
            </div>

            <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
              <h2 class="mb-4 flex items-center gap-2 text-base font-extrabold text-[#141414]">
                <ArrowDownRight class="h-4 w-4 text-[#C81E1E]" />
                <span>بازپرداخت‌های امروز</span>
              </h2>
              <p v-if="reconciliation.refunded_orders.length === 0" class="text-xs text-[#525252]">
                بازپرداختی در این روز ثبت نشده است.
              </p>
              <div v-else class="overflow-x-auto">
                <table class="w-full border-collapse text-sm">
                  <thead>
                    <tr class="border-b border-[#E5E5E5] text-xs font-bold text-[#525252]">
                      <th scope="col" class="px-3 py-2.5 text-start">شماره روزانه</th>
                      <th scope="col" class="px-3 py-2.5 text-start">مشتری</th>
                      <th scope="col" class="px-3 py-2.5 text-start">مبلغ</th>
                      <th scope="col" class="px-3 py-2.5 text-start">پیگیری</th>
                      <th scope="col" class="px-3 py-2.5 text-start">زمان</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-[#E5E5E5]">
                    <tr v-for="row in reconciliation.refunded_orders" :key="row.id">
                      <td class="px-3 py-2.5 text-xs font-bold">
                        #{{ toPersianDigits(row.daily_number ?? row.id) }}
                      </td>
                      <td dir="ltr" class="px-3 py-2.5 text-end text-xs font-mono">
                        {{ toPersianDigits(row.customer_phone) }}
                      </td>
                      <td class="px-3 py-2.5 text-xs font-bold text-[#C81E1E]">
                        {{ formatToman(row.total_amount) }}
                      </td>
                      <td dir="ltr" class="px-3 py-2.5 text-end text-xs text-[#525252]">
                        {{ row.refund_tracking_code || '—' }}
                      </td>
                      <td class="px-3 py-2.5 text-xs text-[#525252]">
                        {{ formatDateTime(row.refunded_at) }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
              <h2 class="mb-4 flex items-center gap-2 text-base font-extrabold text-[#141414]">
                <ArrowUpRight class="h-4 w-4 text-[#C2410C]" />
                <span>صف بازپرداخت باز</span>
                <span class="rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-xs font-bold text-[#C2410C]">
                  {{ toPersianDigits(reconciliation.awaiting_refund_count) }}
                </span>
              </h2>
              <p v-if="reconciliation.awaiting_refund_orders.length === 0" class="text-xs text-[#525252]">
                هیچ سفارشی در انتظار بازپرداخت نیست.
              </p>
              <ul v-else class="divide-y divide-[#E5E5E5] text-sm">
                <li
                  v-for="row in reconciliation.awaiting_refund_orders"
                  :key="row.id"
                  class="flex items-center justify-between gap-3 py-2.5"
                >
                  <div class="min-w-0">
                    <p class="font-bold text-[#141414]">
                      سفارش #{{ toPersianDigits(row.daily_number ?? row.id) }}
                    </p>
                    <p dir="ltr" class="text-xs font-mono text-[#525252]">
                      {{ toPersianDigits(row.customer_phone) }}
                    </p>
                  </div>
                  <span class="shrink-0 text-xs font-extrabold text-[#C2410C]">
                    {{ formatToman(row.total_amount) }}
                  </span>
                </li>
              </ul>
              <p class="mt-4 text-xs text-[#525252]">
                لغوهای پرداخت‌نشده امروز: {{ toPersianDigits(reconciliation.unpaid_canceled_today_count) }}
              </p>
            </section>
          </template>
        </template>

        <template v-else-if="activeTab === 'profit-loss'">
          <div class="flex flex-wrap items-end justify-between gap-4 rounded-3xl border border-[#E5E5E5] bg-white p-4">
            <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="بازه گزارش">
              <button
                v-for="opt in periodOptions"
                :key="opt.value"
                type="button"
                role="tab"
                :aria-selected="period === opt.value"
                class="touch-target rounded-full px-4 py-2 text-xs font-bold transition-colors"
                :class="
                  period === opt.value
                    ? 'bg-[#C81E1E] text-white'
                    : 'border border-[#E5E5E5] bg-[#F3F1ED] text-[#141414] hover:bg-[#FAF8F5]'
                "
                @click="selectPeriod(opt.value)"
              >
                {{ opt.label }}
              </button>
            </div>

            <form
              v-if="period === 'custom'"
              class="flex flex-wrap items-end gap-3"
              @submit.prevent="loadProfitLoss"
            >
              <div class="w-40">
                <DatePicker
                  id="pl-from"
                  v-model="profitDateFrom"
                  label="از تاریخ"
                  size="sm"
                  :max="profitDateTo || todayIso"
                  :clearable="false"
                />
              </div>
              <div class="w-40">
                <DatePicker
                  id="pl-to"
                  v-model="profitDateTo"
                  label="تا تاریخ"
                  size="sm"
                  :min="profitDateFrom || undefined"
                  :max="todayIso"
                  :clearable="false"
                />
              </div>
              <button
                type="submit"
                class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-xs font-bold text-white hover:bg-[#991B1B]"
              >
                اعمال بازه
              </button>
            </form>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                :disabled="exporting !== null"
                class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-bold text-[#141414] hover:border-[#C81E1E] hover:text-[#C81E1E] disabled:opacity-60"
                @click="exportOrders"
              >
                <Download class="h-3.5 w-3.5" />
                <span>{{ exporting === 'orders' ? 'در حال آماده‌سازی...' : 'CSV سفارش‌ها' }}</span>
              </button>
              <button
                type="button"
                :disabled="exporting !== null"
                class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-bold text-[#141414] hover:border-[#C81E1E] hover:text-[#C81E1E] disabled:opacity-60"
                @click="exportExpenses"
              >
                <Download class="h-3.5 w-3.5" />
                <span>{{ exporting === 'expenses' ? 'در حال آماده‌سازی...' : 'CSV هزینه‌ها' }}</span>
              </button>
            </div>
          </div>

          <div v-if="profitLoading" class="space-y-4">
            <AdminStatsSkeleton :count="4" />
            <div class="grid gap-4 lg:grid-cols-2">
              <AdminCardSkeleton v-for="n in 2" :key="n" />
            </div>
          </div>

          <template v-else-if="profitLoss">
            <p dir="ltr" class="text-end text-xs font-semibold text-[#525252]">
              {{ profitLoss.date_from }} - {{ profitLoss.date_to }}
            </p>

            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">درآمد ناخالص</p>
                <p class="mt-2 text-xl font-extrabold text-[#141414]">
                  {{ formatToman(profitLoss.gross_revenue) }}
                </p>
              </div>

              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">بازپرداخت</p>
                <p class="mt-2 text-xl font-extrabold text-[#C81E1E]">
                  {{ formatToman(profitLoss.refunded_amount) }}
                </p>
                <p class="mt-1 text-[11px] text-[#525252]">
                  {{ toPersianDigits(profitLoss.refunded_count) }} سفارش
                </p>
              </div>

              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">هزینه‌ها</p>
                <p class="mt-2 text-xl font-extrabold text-[#141414]">
                  {{ formatToman(profitLoss.total_expenses) }}
                </p>
              </div>

              <div
                class="rounded-3xl border p-5 shadow-sm"
                :class="
                  profitLoss.net_profit < 0
                    ? 'border-[#C81E1E]/30 bg-[#FEF2F2]'
                    : 'border-[#1E5E22]/25 bg-[#EDF7ED]'
                "
              >
                <p class="text-xs font-semibold text-[#525252]">سود خالص</p>
                <p
                  class="mt-2 text-xl font-extrabold"
                  :class="profitLoss.net_profit < 0 ? 'text-[#C81E1E]' : 'text-[#1E5E22]'"
                >
                  {{ formatSignedToman(profitLoss.net_profit) }}
                </p>
                <p class="mt-1 text-[11px] text-[#525252]">
                  درآمد خالص {{ formatToman(profitLoss.net_revenue) }}
                </p>
              </div>
            </div>

            <div class="grid gap-6 lg:grid-cols-2">
              <section class="space-y-3 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
                <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                  <Wallet class="h-4 w-4 text-[#C81E1E]" />
                  <span>درآمد به تفکیک روش پرداخت</span>
                </h2>
                <ul class="divide-y divide-[#E5E5E5] text-sm">
                  <li
                    v-for="method in paymentMethods"
                    :key="method"
                    class="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <p class="font-bold text-[#141414]">{{ PAYMENT_METHOD_LABELS[method] }}</p>
                      <p class="text-xs text-[#525252]">
                        {{ toPersianDigits(profitLoss.revenue_by_payment_method[method].count) }} سفارش
                      </p>
                    </div>
                    <span class="text-xs font-extrabold text-[#C81E1E]">
                      {{ formatToman(profitLoss.revenue_by_payment_method[method].amount) }}
                    </span>
                  </li>
                </ul>
              </section>

              <section class="space-y-3 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
                <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                  <Banknote class="h-4 w-4 text-[#C81E1E]" />
                  <span>هزینه به تفکیک دسته</span>
                </h2>
                <ul class="divide-y divide-[#E5E5E5] text-sm">
                  <li
                    v-for="category in expenseCategories"
                    :key="category"
                    class="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <p class="font-bold text-[#141414]">{{ EXPENSE_CATEGORY_LABELS[category] }}</p>
                      <p class="text-xs text-[#525252]">
                        {{ toPersianDigits(profitLoss.expenses_by_category[category].count) }} رکورد
                      </p>
                    </div>
                    <span class="text-xs font-extrabold text-[#141414]">
                      {{ formatToman(profitLoss.expenses_by_category[category].amount) }}
                    </span>
                  </li>
                </ul>
              </section>
            </div>

            <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
              <h2 class="mb-4 flex items-center gap-2 text-base font-extrabold text-[#141414]">
                <TrendingUp class="h-4 w-4 text-[#C81E1E]" />
                <span>ترکیب درآمد</span>
              </h2>
              <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div class="rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-4">
                  <p class="text-xs text-[#525252]">مبلغ اقلام</p>
                  <p class="mt-1 text-sm font-bold text-[#141414]">
                    {{ formatToman(profitLoss.breakdown.subtotal) }}
                  </p>
                </div>
                <div class="rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-4">
                  <p class="text-xs text-[#525252]">هزینه ارسال</p>
                  <p class="mt-1 text-sm font-bold text-[#141414]">
                    {{ formatToman(profitLoss.breakdown.delivery_fees) }}
                  </p>
                </div>
                <div class="rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-4">
                  <p class="text-xs text-[#525252]">بسته‌بندی</p>
                  <p class="mt-1 text-sm font-bold text-[#141414]">
                    {{ formatToman(profitLoss.breakdown.packaging_fees) }}
                  </p>
                </div>
                <div class="rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-4">
                  <p class="text-xs text-[#525252]">تخفیف کد</p>
                  <p class="mt-1 text-sm font-bold text-[#1E5E22]">
                    {{ formatToman(profitLoss.breakdown.promo_discounts) }}
                  </p>
                </div>
                <div class="rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-4">
                  <p class="text-xs text-[#525252]">تخفیف جایزه</p>
                  <p class="mt-1 text-sm font-bold text-[#1E5E22]">
                    {{ formatToman(profitLoss.breakdown.reward_discounts) }}
                  </p>
                </div>
              </div>
            </section>
          </template>
        </template>

        <template v-else-if="activeTab === 'series'">
          <div class="flex flex-wrap items-end gap-3 rounded-3xl border border-[#E5E5E5] bg-white p-4">
            <div class="w-40">
              <AnimatedDropdown
                id="series-granularity"
                :model-value="granularity"
                :options="granularityOptions"
                label="بازه"
                variant="soft"
                block
                @change="selectGranularity"
              />
            </div>

            <div v-if="granularity === 'monthly'" class="w-40">
              <AnimatedDropdown
                id="series-months"
                v-model="months"
                :options="monthsOptions"
                label="تعداد ماه"
                variant="soft"
                block
                @change="loadSeries"
              />
            </div>

            <template v-else>
              <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="بازه روزانه">
                <button
                  v-for="opt in seriesPeriodOptions"
                  :key="opt.value"
                  type="button"
                  role="tab"
                  :aria-selected="seriesPeriod === opt.value"
                  class="touch-target rounded-full px-4 py-2 text-xs font-bold transition-colors"
                  :class="
                    seriesPeriod === opt.value
                      ? 'bg-[#C81E1E] text-white'
                      : 'border border-[#E5E5E5] bg-[#F3F1ED] text-[#141414] hover:bg-[#FAF8F5]'
                  "
                  @click="selectSeriesPeriod(opt.value)"
                >
                  {{ opt.label }}
                </button>
              </div>

              <form
                v-if="seriesPeriod === 'custom'"
                class="flex flex-wrap items-end gap-3"
                @submit.prevent="loadSeries"
              >
                <div class="w-40">
                  <DatePicker
                    id="series-from"
                    v-model="seriesDateFrom"
                    label="از تاریخ"
                    size="sm"
                    :max="seriesDateTo || todayIso"
                    :clearable="false"
                  />
                </div>
                <div class="w-40">
                  <DatePicker
                    id="series-to"
                    v-model="seriesDateTo"
                    label="تا تاریخ"
                    size="sm"
                    :min="seriesDateFrom || undefined"
                    :max="todayIso"
                    :clearable="false"
                  />
                </div>
                <button
                  type="submit"
                  class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-xs font-bold text-white hover:bg-[#991B1B]"
                >
                  اعمال بازه
                </button>
              </form>
            </template>
          </div>

          <div v-if="seriesLoading" class="space-y-4">
            <AdminStatsSkeleton :count="3" />
            <AdminCardSkeleton />
          </div>

          <template v-else-if="series">
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">جمع درآمد ناخالص</p>
                <p class="mt-2 text-xl font-extrabold text-[#141414]">
                  {{ formatToman(series.summary.gross_revenue) }}
                </p>
              </div>
              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">جمع هزینه‌ها</p>
                <p class="mt-2 text-xl font-extrabold text-[#141414]">
                  {{ formatToman(series.summary.total_expenses) }}
                </p>
              </div>
              <div
                class="rounded-3xl border p-5 shadow-sm"
                :class="
                  series.summary.net_profit < 0
                    ? 'border-[#C81E1E]/30 bg-[#FEF2F2]'
                    : 'border-[#1E5E22]/25 bg-[#EDF7ED]'
                "
              >
                <p class="text-xs font-semibold text-[#525252]">جمع سود خالص</p>
                <p
                  class="mt-2 text-xl font-extrabold"
                  :class="series.summary.net_profit < 0 ? 'text-[#C81E1E]' : 'text-[#1E5E22]'"
                >
                  {{ formatSignedToman(series.summary.net_profit) }}
                </p>
              </div>
              <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
                <p class="text-xs font-semibold text-[#525252]">تعداد سفارش</p>
                <p class="mt-2 text-xl font-extrabold text-[#141414]">
                  {{ toPersianDigits(series.summary.orders_count) }}
                </p>
              </div>
            </div>

            <section class="space-y-4 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
              <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                <TrendingUp class="h-4 w-4 text-[#C81E1E]" />
                <span>سود خالص هر بازه</span>
              </h2>
              <div class="space-y-2">
                <div
                  v-for="point in series.series"
                  :key="point.label"
                  class="rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-xs"
                >
                  <div class="flex items-center justify-between font-bold text-[#141414]">
                    <span dir="ltr">{{ point.label }}</span>
                    <span :class="point.net_profit < 0 ? 'text-[#C81E1E]' : 'text-[#1E5E22]'">
                      {{ formatSignedToman(point.net_profit) }}
                    </span>
                  </div>
                  <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-[#E5E5E5]">
                    <div
                      class="h-full rounded-full"
                      :class="point.net_profit < 0 ? 'bg-[#C81E1E]' : 'bg-[#1E5E22]'"
                      :style="{ width: seriesBarWidth(point.net_profit) }"
                    />
                  </div>
                  <div class="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-[#525252]">
                    <span>درآمد {{ formatToman(point.gross_revenue) }}</span>
                    <span>هزینه {{ formatToman(point.total_expenses) }}</span>
                    <span>{{ toPersianDigits(point.orders_count) }} سفارش</span>
                  </div>
                </div>
              </div>
            </section>
          </template>
        </template>

        <template v-else>
          <section class="space-y-4 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                <History class="h-4 w-4 text-[#C81E1E]" />
                <span>آخرین شیفت‌های صندوق</span>
              </h2>
              <div class="flex items-center gap-3">
                <span class="text-xs text-[#525252]">
                  {{ toPersianDigits(shiftsCount) }} شیفت ثبت‌شده
                </span>
                <button
                  type="button"
                  :disabled="shiftsLoading"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-semibold text-[#525252] hover:bg-[#F3F1ED] disabled:opacity-60"
                  @click="loadShifts"
                >
                  <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': shiftsLoading }" />
                  <span>به‌روزرسانی</span>
                </button>
              </div>
            </div>

            <div v-if="shiftsLoading" class="py-6 text-center text-xs text-[#525252]">
              در حال دریافت شیفت‌ها...
            </div>
            <p v-else-if="shifts.length === 0" class="py-4 text-xs text-[#525252]">
              هنوز شیفتی ثبت نشده است.
            </p>
            <div v-else class="overflow-x-auto">
              <table class="w-full border-collapse text-sm">
                <thead>
                  <tr class="border-b border-[#E5E5E5] text-xs font-bold text-[#525252]">
                    <th scope="col" class="px-3 py-2.5 text-start">شماره شیفت</th>
                    <th scope="col" class="px-3 py-2.5 text-start">وضعیت</th>
                    <th scope="col" class="px-3 py-2.5 text-start">باز کننده</th>
                    <th scope="col" class="px-3 py-2.5 text-start">زمان باز شدن</th>
                    <th scope="col" class="px-3 py-2.5 text-start">زمان بستن</th>
                    <th scope="col" class="px-3 py-2.5 text-start">موجودی اولیه</th>
                    <th scope="col" class="px-3 py-2.5 text-start">اختلاف نقدی</th>
                    <th scope="col" class="px-3 py-2.5 text-start">اختلاف کارتخوان</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E5E5E5]">
                  <tr v-for="shift in shifts" :key="shift.id">
                    <td class="px-3 py-2.5 text-xs font-bold">#{{ toPersianDigits(shift.id) }}</td>
                    <td class="px-3 py-2.5 text-xs">
                      <span
                        class="rounded-full px-2.5 py-0.5 font-bold"
                        :class="shift.status === 'OPEN' ? 'bg-[#EDF7ED] text-[#1E5E22]' : 'bg-[#F3F1ED] text-[#525252]'"
                      >
                        {{ shift.status === 'OPEN' ? 'باز' : 'بسته' }}
                      </span>
                    </td>
                    <td class="px-3 py-2.5 text-xs">{{ shift.opened_by_name || '—' }}</td>
                    <td class="px-3 py-2.5 text-xs text-[#525252]">{{ formatDateTime(shift.opened_at) }}</td>
                    <td class="px-3 py-2.5 text-xs text-[#525252]">
                      {{ shift.closed_at ? formatDateTime(shift.closed_at) : '—' }}
                    </td>
                    <td class="px-3 py-2.5 text-xs font-bold">{{ formatToman(shift.opening_float) }}</td>
                    <td class="px-3 py-2.5 text-xs font-bold" :class="(shift.cash_discrepancy ?? 0) < 0 ? 'text-[#C81E1E]' : 'text-[#1E5E22]'">
                      {{ shift.cash_discrepancy === null ? '—' : formatSignedToman(shift.cash_discrepancy) }}
                    </td>
                    <td class="px-3 py-2.5 text-xs font-bold" :class="(shift.card_pos_discrepancy ?? 0) < 0 ? 'text-[#C81E1E]' : 'text-[#1E5E22]'">
                      {{ shift.card_pos_discrepancy === null ? '—' : formatSignedToman(shift.card_pos_discrepancy) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </template>
      </div>
    </template>
  </div>
</template>
