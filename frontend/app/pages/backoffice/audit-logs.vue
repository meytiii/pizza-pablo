<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ChevronDown, Filter, ScrollText, ShieldCheck } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeReload } from '~/composables/useBackofficeReload'
import DatePicker from '~/components/ui/DatePicker.vue'
import AdminTableSkeleton from '~/components/skeletons/AdminTableSkeleton.vue'
import { backofficeApi } from '~/services/api'
import { useBackofficeStore } from '~/stores/backoffice'
import type { AuditLogEntry } from '~/types'

definePageMeta({
  backoffice: {
    title: 'گزارش عملیات حساس',
    subtitle: 'رد پای تغییرات کارمندان، سفارش‌ها و کدهای تخفیف',
  },
})

useBackofficeReload(loadEntries)

const { formatDateTime, toPersianDigits } = usePersian()
const backofficeStore = useBackofficeStore()

const entries = ref<AuditLogEntry[]>([])
const totalCount = ref(0)
const loading = ref(true)
const expandedId = ref<number | null>(null)

const todayIso = new Date().toISOString().slice(0, 10)

const filters = ref({
  action: '',
  target_type: '',
  target_id: '',
  date_from: '',
  date_to: '',
  limit: 20,
  offset: 0,
})

const actionLabels: Record<string, string> = {
  ORDER_CANCELLATION_REJECTED: 'رد درخواست لغو سفارش',
  STAFF_CREATED: 'ایجاد کارمند',
  STAFF_UPDATED: 'ویرایش کارمند',
  STAFF_PASSWORD_RESET: 'بازنشانی رمز کارمند',
  STAFF_PASSWORD_CHANGED: 'تغییر رمز عبور',
  ORDER_CANCELED: 'لغو سفارش',
  ORDER_REFUNDED: 'عودت وجه سفارش',
  POS_ORDER_CREATED: 'ثبت سفارش صندوق',
  PROMO_CODE_CHANGED: 'تغییر کد تخفیف',
  CATEGORY_CREATED: 'ایجاد دسته‌بندی',
  CATEGORY_UPDATED: 'ویرایش دسته‌بندی',
  CATEGORY_DELETED: 'حذف دسته‌بندی',
  ADDON_CREATED: 'ایجاد افزودنی',
  ADDON_UPDATED: 'ویرایش افزودنی',
  ADDON_DELETED: 'حذف افزودنی',
  MEDIA_ASSET_CREATED: 'بارگذاری رسانه',
  MEDIA_ASSET_UPDATED: 'ویرایش رسانه',
  MEDIA_ASSET_DELETED: 'حذف رسانه',
  EXPENSE_CREATED: 'ثبت هزینه',
  EXPENSE_UPDATED: 'ویرایش هزینه',
  EXPENSE_DELETED: 'حذف هزینه',
  SHIFT_OPENED: 'باز کردن شیفت صندوق',
  SHIFT_CLOSED: 'بستن شیفت صندوق',
}

function actionLabel(action: string): string {
  return actionLabels[action] || action
}

function actionBadgeClass(action: string): string {
  if (action.startsWith('STAFF')) return 'bg-[#141414] text-white'
  if (action.startsWith('SHIFT')) return 'bg-[#1E5E22]/10 text-[#1E5E22]'
  if (action.startsWith('EXPENSE')) return 'bg-[#FEF2F2] text-[#C81E1E]'
  if (action.includes('CANCELLATION')) return 'bg-[#FFF7ED] text-[#C2410C]'
  return 'bg-[#F3F1ED] text-[#525252]'
}

async function loadEntries() {
  loading.value = true
  try {
    const res = await backofficeApi.auditLogs.list({
      action: filters.value.action.trim() || undefined,
      target_type: filters.value.target_type.trim() || undefined,
      target_id: filters.value.target_id.trim() || undefined,
      date_from: filters.value.date_from || undefined,
      date_to: filters.value.date_to || undefined,
      limit: filters.value.limit,
      offset: filters.value.offset,
    })
    entries.value = res.results
    totalCount.value = res.count
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت گزارش عملیات ناموفق بود')
  } finally {
    loading.value = false
  }
}

function applyFilters() {
  filters.value.offset = 0
  void loadEntries()
}

function resetFilters() {
  filters.value = {
    action: '',
    target_type: '',
    target_id: '',
    date_from: '',
    date_to: '',
    limit: 20,
    offset: 0,
  }
  void loadEntries()
}

function toggleRow(id: number) {
  expandedId.value = expandedId.value === id ? null : id
}

const totalPages = computed(() => Math.max(1, Math.ceil(totalCount.value / filters.value.limit)))
const currentPage = computed(() => Math.floor(filters.value.offset / filters.value.limit) + 1)
const hasNextPage = computed(() => filters.value.offset + filters.value.limit < totalCount.value)

function goPage(direction: 1 | -1) {
  const nextOffset = filters.value.offset + direction * filters.value.limit
  if (nextOffset < 0) return
  filters.value.offset = nextOffset
  void loadEntries()
}

function formatChanges(changes: Record<string, unknown>): string {
  return JSON.stringify(changes, null, 2)
}

onMounted(async () => {
  await backofficeStore.hydrateSession()
  if (!backofficeStore.isManager) {
    loading.value = false
    return
  }
  await loadEntries()
})

useHead({
  title: 'گزارش عملیات | پنل مدیریت پیتزا پابلو',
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
        گزارش عملیات فقط برای نقش «مدیر کل» قابل مشاهده است.
      </p>
    </div>

    <template v-else>
      <form
        class="mb-4 flex flex-wrap items-end gap-3 rounded-3xl border border-[#E5E5E5] bg-white p-4"
        @submit.prevent="applyFilters"
      >
        <div class="min-w-40 flex-1">
          <label for="audit-action" class="mb-1 block text-xs font-bold text-[#525252]">نوع عملیات</label>
          <input
            id="audit-action"
            v-model="filters.action"
            dir="ltr"
            type="text"
            placeholder="ORDER_CANCELLATION_REJECTED"
            class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-sm"
          />
        </div>
        <div class="min-w-32 flex-1">
          <label for="audit-target-type" class="mb-1 block text-xs font-bold text-[#525252]">نوع موجودیت</label>
          <input
            id="audit-target-type"
            v-model="filters.target_type"
            dir="ltr"
            type="text"
            placeholder="Order"
            class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-sm"
          />
        </div>
        <div class="min-w-28 flex-1">
          <label for="audit-target-id" class="mb-1 block text-xs font-bold text-[#525252]">شناسه</label>
          <input
            id="audit-target-id"
            v-model="filters.target_id"
            dir="ltr"
            type="text"
            inputmode="numeric"
            class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-sm"
          />
        </div>
        <div class="w-40">
          <DatePicker
            id="audit-from"
            v-model="filters.date_from"
            label="از تاریخ"
            size="sm"
            :max="filters.date_to || todayIso"
          />
        </div>
        <div class="w-40">
          <DatePicker
            id="audit-to"
            v-model="filters.date_to"
            label="تا تاریخ"
            size="sm"
            :min="filters.date_from || undefined"
            :max="todayIso"
          />
        </div>
        <div class="flex items-center gap-2">
          <button
            type="submit"
            class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#991B1B]"
          >
            <Filter class="h-4 w-4" />
            <span>اعمال فیلتر</span>
          </button>
          <button
            type="button"
            class="touch-target rounded-full border border-[#E5E5E5] px-4 py-2 text-sm font-bold text-[#525252]"
            @click="resetFilters"
          >
            پاک‌سازی
          </button>
        </div>
      </form>

      <AdminTableSkeleton
        v-if="loading"
        :rows="6"
       
        label="در حال دریافت گزارش عملیات"
      />

      <div
        v-else-if="entries.length === 0"
        class="rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center"
      >
        <ScrollText class="mx-auto mb-3 h-8 w-8 text-[#737373]" />
        <p class="text-base font-bold text-[#141414]">عملیاتی ثبت نشده است</p>
        <p class="mt-1 text-sm text-[#525252]">با انجام تغییرات مدیریتی، گزارش‌ها اینجا نمایش داده می‌شوند.</p>
      </div>

      <template v-else>
        <p class="mb-2 text-xs font-semibold text-[#525252]">
          {{ toPersianDigits(totalCount) }} رکورد
        </p>
        <div class="overflow-hidden rounded-3xl border border-[#E5E5E5] bg-white">
          <table class="w-full text-start text-sm">
            <thead class="bg-[#FAF8F5] text-xs font-bold text-[#525252]">
              <tr>
                <th scope="col" class="px-4 py-3 text-start">زمان</th>
                <th scope="col" class="px-4 py-3 text-start">عملیات</th>
                <th scope="col" class="px-4 py-3 text-start">کاربر</th>
                <th scope="col" class="px-4 py-3 text-start">هدف</th>
                <th scope="col" class="px-4 py-3 text-start">توضیح</th>
                <th scope="col" class="px-4 py-3 text-start">جزئیات</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="entry in entries" :key="entry.id">
                <tr class="border-t border-[#E5E5E5] transition-colors hover:bg-[#FAF8F5]">
                  <td class="px-4 py-3 text-xs text-[#525252]">
                    {{ formatDateTime(entry.created_at) }}
                  </td>
                  <td class="px-4 py-3">
                    <span
                      class="inline-flex rounded-full px-3 py-1 text-xs font-bold"
                      :class="actionBadgeClass(entry.action)"
                    >
                      {{ actionLabel(entry.action) }}
                    </span>
                  </td>
                  <td class="px-4 py-3 text-xs font-semibold text-[#141414]">
                    <span dir="ltr">{{ toPersianDigits(entry.actor_phone_snapshot) || '—' }}</span>
                  </td>
                  <td class="px-4 py-3 text-xs text-[#525252]">
                    <span dir="ltr">{{ entry.target_type }} #{{ entry.target_id }}</span>
                  </td>
                  <td class="px-4 py-3 text-xs text-[#141414]">{{ entry.summary }}</td>
                  <td class="px-4 py-3">
                    <button
                      type="button"
                      class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] px-3 py-1.5 text-xs font-bold text-[#141414] transition-colors hover:border-[#C81E1E] hover:text-[#C81E1E]"
                      :aria-expanded="expandedId === entry.id"
                      @click="toggleRow(entry.id)"
                    >
                      <ChevronDown
                        class="h-3.5 w-3.5 transition-transform"
                        :class="expandedId === entry.id ? 'rotate-180' : ''"
                      />
                      <span>{{ expandedId === entry.id ? 'بستن' : 'نمایش' }}</span>
                    </button>
                  </td>
                </tr>
                <tr v-if="expandedId === entry.id" class="border-t border-[#E5E5E5] bg-[#FAF8F5]">
                  <td colspan="6" class="px-4 py-3">
                    <pre
                      dir="ltr"
                      class="max-h-64 overflow-auto rounded-xl bg-[#141414] p-3 text-[11px] leading-relaxed text-[#F59E0B]"
                    >{{ formatChanges(entry.changes) }}</pre>
                    <p v-if="entry.ip_address" dir="ltr" class="mt-2 text-[11px] text-[#737373]">
                      IP: {{ entry.ip_address }}
                    </p>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <div v-if="totalCount > filters.limit" class="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            :disabled="filters.offset === 0"
            class="touch-target rounded-full border border-[#E5E5E5] bg-white px-4 py-2 text-sm font-bold text-[#525252] disabled:opacity-50"
            @click="goPage(-1)"
          >
            صفحه قبل
          </button>
          <span class="text-xs font-semibold text-[#525252]">
            صفحه {{ toPersianDigits(currentPage) }} از {{ toPersianDigits(totalPages) }}
          </span>
          <button
            type="button"
            :disabled="!hasNextPage"
            class="touch-target rounded-full border border-[#E5E5E5] bg-white px-4 py-2 text-sm font-bold text-[#525252] disabled:opacity-50"
            @click="goPage(1)"
          >
            صفحه بعد
          </button>
        </div>
      </template>
    </template>
  </div>
</template>
