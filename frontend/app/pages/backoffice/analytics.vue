<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { BarChart3, Clock, RefreshCw, TrendingDown, TrendingUp } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeReload } from '~/composables/useBackofficeReload'
import DatePicker from '~/components/ui/DatePicker.vue'
import AdminStatsSkeleton from '~/components/skeletons/AdminStatsSkeleton.vue'
import AdminCardSkeleton from '~/components/skeletons/AdminCardSkeleton.vue'
import { backofficeApi } from '~/services/api'
import type { AnalyticsPeriod, SalesAnalyticsResponse } from '~/types'

definePageMeta({
  backoffice: {
    title: 'تحلیل و گزارش فروش',
    subtitle: 'پایش فروش ناخالص و خالص، پرفروش‌ترین غذاها و ساعات شلوغی',
  },
})

useBackofficeReload(loadAnalytics)

const { formatToman, toPersianDigits } = usePersian()

const todayIso = new Date().toISOString().slice(0, 10)
const weekAgoDate = new Date()
weekAgoDate.setUTCDate(weekAgoDate.getUTCDate() - 6)
const weekAgoIso = weekAgoDate.toISOString().slice(0, 10)

const period = ref<AnalyticsPeriod>('7d')
const dateFrom = ref(weekAgoIso)
const dateTo = ref(todayIso)
const loading = ref(true)
const errorMessage = ref('')
const analytics = ref<SalesAnalyticsResponse | null>(null)

const periodOptions: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: 'today', label: 'امروز' },
  { value: '7d', label: '۷ روز گذشته' },
  { value: '30d', label: '۳۰ روز گذشته' },
  { value: 'custom', label: 'بازه دلخواه' },
]

const maxPeakOrders = computed(() => {
  if (!analytics.value) return 1
  return Math.max(1, ...analytics.value.peak_hours.map(h => h.order_count))
})

const peakHoursSortedHighlight = computed(() => {
  if (!analytics.value) return []
  return analytics.value.peak_hours.filter(h => h.order_count > 0)
})

async function loadAnalytics() {
  loading.value = true
  errorMessage.value = ''
  try {
    analytics.value = await backofficeApi.analytics.getSales({
      period: period.value,
      ...(period.value === 'custom'
        ? { date_from: dateFrom.value, date_to: dateTo.value }
        : {}),
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'خطا در دریافت گزارش فروش'
    errorMessage.value = msg
    toast.error(msg)
  } finally {
    loading.value = false
  }
}

async function selectPeriod(nextPeriod: AnalyticsPeriod) {
  period.value = nextPeriod
  if (nextPeriod !== 'custom') {
    await loadAnalytics()
  }
}

onMounted(() => {
  void loadAnalytics()
})

useHead({
  title: 'تحلیل و گزارش فروش | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div>
    <Teleport to="#backoffice-header-actions">
        <button
          type="button"
          class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#991B1B]"
          @click="loadAnalytics"
        >
          <RefreshCw class="h-4 w-4" />
          <span>بروزرسانی گزارش</span>
        </button>
    </Teleport>

      <div class="space-y-6">
        <div class="flex flex-wrap items-end justify-between gap-4 rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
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
            @submit.prevent="loadAnalytics"
          >
            <div class="w-44">
              <DatePicker
                id="an-from"
                v-model="dateFrom"
                label="از تاریخ"
                size="sm"
                :max="dateTo || todayIso"
                :clearable="false"
              />
            </div>
            <div class="w-44">
              <DatePicker
                id="an-to"
                v-model="dateTo"
                label="تا تاریخ"
                size="sm"
                :min="dateFrom || undefined"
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
        </div>

        <div
          v-if="errorMessage"
          role="alert"
          class="rounded-2xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-4 text-sm font-medium text-[#C81E1E]"
        >
          {{ errorMessage }}
        </div>

        <div v-if="loading" class="space-y-4">
          <AdminStatsSkeleton :count="4" />
          <div class="grid gap-4 lg:grid-cols-2">
            <AdminCardSkeleton v-for="n in 2" :key="n" :lines="4" />
          </div>
        </div>

        <template v-else-if="analytics">
          <p dir="ltr" class="text-end text-xs font-semibold text-[#525252]">
            {{ analytics.date_from }} - {{ analytics.date_to }}
          </p>

          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
              <p class="text-xs font-semibold text-[#525252]">فروش ناخالص</p>
              <p class="mt-2 text-xl font-extrabold text-[#141414]">{{ formatToman(analytics.gross_sales) }}</p>
            </div>

            <div class="rounded-3xl border border-[#C81E1E]/25 bg-[#F3F1ED] p-5 shadow-sm">
              <p class="text-xs font-semibold text-[#525252]">فروش خالص</p>
              <p class="mt-2 text-xl font-extrabold text-[#C81E1E]">{{ formatToman(analytics.net_sales) }}</p>
            </div>

            <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
              <p class="text-xs font-semibold text-[#525252]">تعداد سفارش پرداخت‌شده</p>
              <p class="mt-2 text-xl font-extrabold text-[#141414]">{{ toPersianDigits(analytics.paid_orders_count) }} سفارش</p>
            </div>

            <div class="rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm">
              <p class="text-xs font-semibold text-[#525252]">میانگین سبد سفارش</p>
              <p class="mt-2 text-xl font-extrabold text-[#141414]">{{ formatToman(analytics.average_order_value) }}</p>
            </div>
          </div>

          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
              <p class="text-xs text-[#525252]">مجموع تخفیف‌ها</p>
              <p class="mt-1 text-base font-bold text-[#1E5E22]">{{ formatToman(analytics.total_discounts) }}</p>
            </div>
            <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
              <p class="text-xs text-[#525252]">مجموع هزینه ارسال</p>
              <p class="mt-1 text-base font-bold text-[#141414]">{{ formatToman(analytics.total_delivery_fees) }}</p>
            </div>
            <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
              <p class="text-xs text-[#525252]">مجموع بسته‌بندی</p>
              <p class="mt-1 text-base font-bold text-[#141414]">{{ formatToman(analytics.total_packaging_fees) }}</p>
            </div>
            <div class="rounded-2xl border border-[#E5E5E5] bg-white p-4">
              <p class="text-xs text-[#525252]">سفارش‌های مرجوع‌شده ({{ toPersianDigits(analytics.refunded_count) }})</p>
              <p class="mt-1 text-base font-bold text-[#C81E1E]">{{ formatToman(analytics.refunded_amount) }}</p>
            </div>
          </div>

          <div class="grid gap-6 lg:grid-cols-2">
            <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm space-y-4">
              <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                <TrendingUp class="h-4 w-4 text-[#1E5E22]" />
                <span>۱۰ محصول پرفروش</span>
              </h2>
              <p v-if="analytics.top_products.length === 0" class="text-xs text-[#525252]">
                در این بازه داده‌ای ثبت نشده است.
              </p>
              <ul v-else class="divide-y divide-[#E5E5E5] text-sm">
                <li
                  v-for="(item, idx) in analytics.top_products"
                  :key="`${item.product_name}-${idx}`"
                  class="flex items-center justify-between gap-3 py-2.5"
                >
                  <div class="min-w-0">
                    <p class="truncate font-bold text-[#141414]">
                      {{ toPersianDigits(idx + 1) }}. {{ item.product_name }}
                    </p>
                    <p class="text-xs text-[#525252]">{{ toPersianDigits(item.quantity) }} عدد</p>
                  </div>
                  <span class="shrink-0 text-xs font-extrabold text-[#C81E1E]">
                    {{ formatToman(item.revenue) }}
                  </span>
                </li>
              </ul>
            </section>

            <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm space-y-4">
              <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
                <TrendingDown class="h-4 w-4 text-[#C2410C]" />
                <span>۵ محصول کم‌فروش (موجود)</span>
              </h2>
              <p v-if="analytics.least_selling_products.length === 0" class="text-xs text-[#525252]">
                محصولی یافت نشد.
              </p>
              <ul v-else class="divide-y divide-[#E5E5E5] text-sm">
                <li
                  v-for="item in analytics.least_selling_products"
                  :key="item.id"
                  class="flex items-center justify-between gap-3 py-2.5"
                >
                  <span class="font-bold text-[#141414]">{{ item.name }}</span>
                  <span class="rounded-full bg-[#FAF8F5] px-3 py-1 text-xs font-bold text-[#525252]">
                    {{ toPersianDigits(item.quantity_sold) }} فروش
                  </span>
                </li>
              </ul>
            </section>
          </div>

          <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm space-y-4">
            <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
              <Clock class="h-4 w-4 text-[#C81E1E]" />
              <span>ساعات اوج سفارش (۲۴ ساعته)</span>
            </h2>
            <p v-if="peakHoursSortedHighlight.length === 0" class="text-xs text-[#525252]">
              سفارشی در این بازه ثبت نشده است.
            </p>
            <div v-else class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <div
                v-for="row in analytics.peak_hours"
                :key="row.hour"
                class="rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-xs"
              >
                <div class="flex items-center justify-between font-bold text-[#141414]">
                  <span>ساعت {{ toPersianDigits(String(row.hour).padStart(2, '0')) }}:۰۰</span>
                  <span>{{ toPersianDigits(row.order_count) }} سفارش</span>
                </div>
                <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-[#E5E5E5]">
                  <div
                    class="h-full rounded-full bg-[#C81E1E]"
                    :style="{ width: `${Math.round((row.order_count / maxPeakOrders) * 100)}%` }"
                  />
                </div>
                <p class="mt-1 text-[11px] text-[#525252]">{{ formatToman(row.revenue) }}</p>
              </div>
            </div>
          </section>

          <section class="rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm space-y-4">
            <h2 class="flex items-center gap-2 text-base font-extrabold text-[#141414]">
              <BarChart3 class="h-4 w-4 text-[#C81E1E]" />
              <span>روند روزانه فروش</span>
            </h2>
            <div class="overflow-x-auto">
              <table class="w-full border-collapse text-sm">
                <thead>
                  <tr class="border-b border-[#E5E5E5] text-start text-xs font-bold text-[#525252]">
                    <th scope="col" class="px-3 py-2.5 text-start">تاریخ</th>
                    <th scope="col" class="px-3 py-2.5 text-start">تعداد سفارش</th>
                    <th scope="col" class="px-3 py-2.5 text-start">درآمد</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E5E5E5]">
                  <tr v-for="day in analytics.daily_trend" :key="day.date" class="hover:bg-[#F3F1ED]">
                    <td dir="ltr" class="px-3 py-2.5 text-end font-mono text-xs">{{ day.date }}</td>
                    <td class="px-3 py-2.5 text-xs font-bold">{{ toPersianDigits(day.order_count) }}</td>
                    <td class="px-3 py-2.5 text-xs font-bold text-[#C81E1E]">{{ formatToman(day.revenue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </template>
      </div>
  </div>
</template>
