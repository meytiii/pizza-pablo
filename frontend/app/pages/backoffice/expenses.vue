<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Download, Filter, Plus, Receipt, ShieldCheck, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeReload } from '~/composables/useBackofficeReload'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import { downloadCsvFile } from '~/composables/useCsvDownload'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import DatePicker from '~/components/ui/DatePicker.vue'
import AdminTableSkeleton from '~/components/skeletons/AdminTableSkeleton.vue'
import { backofficeApi } from '~/services/api'
import { useBackofficeStore } from '~/stores/backoffice'
import { EXPENSE_CATEGORY_LABELS } from '~/utils/financeLabels'
import type { ExpenseAdmin, ExpenseCategory, ExpenseWritePayload } from '~/types'

definePageMeta({
  backoffice: {
    title: 'هزینه‌های روزانه',
    subtitle: 'ثبت و پیگیری مخارج عملیاتی که از سود کسر می‌شوند',
  },
})

useBackofficeReload(loadExpenses)

const { formatToman, toPersianDigits } = usePersian()
const backofficeStore = useBackofficeStore()

const todayIso = new Date().toISOString().slice(0, 10)

const expenses = ref<ExpenseAdmin[]>([])
const totalCount = ref(0)
const totalFilteredAmount = ref(0)
const loading = ref(true)
const exporting = ref(false)

const filters = ref({
  category: '' as ExpenseCategory | '',
  search: '',
  date_from: '',
  date_to: '',
  limit: 20,
  offset: 0,
})

const categoryOptions = [
  { value: '', label: 'همه دسته‌ها' },
  ...(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map(value => ({
    value,
    label: EXPENSE_CATEGORY_LABELS[value],
  })),
]

const formCategoryOptions = categoryOptions.filter(option => option.value !== '')

const expenseDialogRef = ref<HTMLDialogElement | null>(null)
const deleteDialogRef = ref<HTMLDialogElement | null>(null)
const editingExpenseId = ref<number | null>(null)
const saving = ref(false)
const deleting = ref(false)
const expenseToDelete = ref<ExpenseAdmin | null>(null)

const expenseForm = ref({
  title: '',
  category: 'OTHER' as ExpenseCategory,
  amount: 0,
  expense_date: todayIso,
  notes: '',
})

useDialogLightDismiss(expenseDialogRef, () => {
  void closeExpenseDialog()
})
useDialogLightDismiss(deleteDialogRef, () => {
  void closeDeleteDialog()
})

const totalPages = computed(() => Math.max(1, Math.ceil(totalCount.value / filters.value.limit)))
const currentPage = computed(() => Math.floor(filters.value.offset / filters.value.limit) + 1)
const hasNextPage = computed(() => filters.value.offset + filters.value.limit < totalCount.value)

async function loadExpenses() {
  loading.value = true
  try {
    const res = await backofficeApi.expenses.list({
      category: filters.value.category || undefined,
      search: filters.value.search.trim() || undefined,
      date_from: filters.value.date_from || undefined,
      date_to: filters.value.date_to || undefined,
      limit: filters.value.limit,
      offset: filters.value.offset,
    })
    expenses.value = res.results
    totalCount.value = res.count
    totalFilteredAmount.value = res.total_filtered_amount
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت فهرست هزینه‌ها ناموفق بود')
  } finally {
    loading.value = false
  }
}

function applyFilters() {
  filters.value.offset = 0
  void loadExpenses()
}

function resetFilters() {
  filters.value = {
    category: '',
    search: '',
    date_from: '',
    date_to: '',
    limit: 20,
    offset: 0,
  }
  void loadExpenses()
}

function goPage(direction: 1 | -1) {
  const nextOffset = filters.value.offset + direction * filters.value.limit
  if (nextOffset < 0) return
  filters.value.offset = nextOffset
  void loadExpenses()
}

function openCreateDialog() {
  editingExpenseId.value = null
  expenseForm.value = {
    title: '',
    category: 'OTHER',
    amount: 0,
    expense_date: todayIso,
    notes: '',
  }
  expenseDialogRef.value?.showModal()
}

function openEditDialog(expense: ExpenseAdmin) {
  editingExpenseId.value = expense.id
  expenseForm.value = {
    title: expense.title,
    category: expense.category,
    amount: expense.amount,
    expense_date: expense.expense_date,
    notes: expense.notes,
  }
  expenseDialogRef.value?.showModal()
}

async function closeExpenseDialog() {
  await closeDialogSmoothly(expenseDialogRef.value)
}

async function saveExpense() {
  const payload: ExpenseWritePayload = {
    title: expenseForm.value.title.trim(),
    category: expenseForm.value.category,
    amount: Math.round(Number(expenseForm.value.amount)),
    expense_date: expenseForm.value.expense_date || todayIso,
    notes: expenseForm.value.notes.trim(),
  }
  if (!payload.title) {
    toast.error('عنوان هزینه را وارد کنید')
    return
  }
  if (!Number.isFinite(payload.amount) || payload.amount < 1) {
    toast.error('مبلغ هزینه باید بزرگ‌تر از صفر باشد')
    return
  }

  saving.value = true
  try {
    if (editingExpenseId.value !== null) {
      await backofficeApi.expenses.update(editingExpenseId.value, payload)
      toast.success('هزینه ویرایش شد')
    } else {
      await backofficeApi.expenses.create(payload)
      toast.success('هزینه ثبت شد')
    }
    await Promise.all([closeExpenseDialog(), loadExpenses()])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ذخیره هزینه ناموفق بود')
  } finally {
    saving.value = false
  }
}

function openDeleteDialog(expense: ExpenseAdmin) {
  expenseToDelete.value = expense
  deleteDialogRef.value?.showModal()
}

async function closeDeleteDialog() {
  await closeDialogSmoothly(deleteDialogRef.value)
}

async function confirmDeleteExpense() {
  if (!expenseToDelete.value) return
  deleting.value = true
  try {
    await backofficeApi.expenses.delete(expenseToDelete.value.id)
    toast.success('هزینه حذف شد')
    expenseToDelete.value = null
    await Promise.all([closeDeleteDialog(), loadExpenses()])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'حذف هزینه ناموفق بود')
  } finally {
    deleting.value = false
  }
}

async function exportExpenses() {
  exporting.value = true
  try {
    const file = await backofficeApi.reports.exportExpensesCsv({
      category: filters.value.category || undefined,
      search: filters.value.search.trim() || undefined,
      date_from: filters.value.date_from || undefined,
      date_to: filters.value.date_to || undefined,
    })
    downloadCsvFile(file)
    toast.success('خروجی CSV آماده شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تهیه خروجی CSV ناموفق بود')
  } finally {
    exporting.value = false
  }
}

onMounted(async () => {
  await backofficeStore.hydrateSession()
  if (!backofficeStore.isManager) {
    loading.value = false
    return
  }
  await loadExpenses()
})

useHead({
  title: 'هزینه‌های روزانه | پنل مدیریت پیتزا پابلو',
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
        ثبت هزینه فقط برای نقش «مدیر کل» امکان‌پذیر است.
      </p>
    </div>

    <template v-else>
      <Teleport to="#backoffice-header-actions">
        <button
          type="button"
          :disabled="exporting"
          class="touch-target inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-4 py-2.5 text-xs font-bold text-[#141414] transition-colors hover:border-[#C81E1E] hover:text-[#C81E1E] disabled:opacity-60"
          @click="exportExpenses"
        >
          <Download class="h-4 w-4" />
          <span>{{ exporting ? 'در حال آماده‌سازی...' : 'خروجی CSV' }}</span>
        </button>
        <button
          type="button"
          class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#991B1B]"
          @click="openCreateDialog"
        >
          <Plus class="h-4 w-4" />
          <span>ثبت هزینه جدید</span>
        </button>
      </Teleport>

      <form
        class="mb-4 flex flex-wrap items-end gap-3 rounded-3xl border border-[#E5E5E5] bg-white p-4"
        @submit.prevent="applyFilters"
      >
        <div class="min-w-40 flex-1">
          <label for="expense-search" class="mb-1 block text-xs font-bold text-[#525252]">جستجو</label>
          <input
            id="expense-search"
            v-model="filters.search"
            type="text"
            placeholder="عنوان یا توضیحات"
            class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-sm"
          />
        </div>
        <div class="w-44">
          <AnimatedDropdown
            id="expense-category"
            v-model="filters.category"
            :options="categoryOptions"
            label="دسته‌بندی"
            variant="soft"
            block
            @change="applyFilters"
          />
        </div>
        <div class="w-40">
          <DatePicker
            id="expense-from"
            v-model="filters.date_from"
            label="از تاریخ"
            size="sm"
            :max="filters.date_to || todayIso"
          />
        </div>
        <div class="w-40">
          <DatePicker
            id="expense-to"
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
        label="در حال دریافت فهرست هزینه‌ها"
      />

      <div
        v-else-if="expenses.length === 0"
        class="rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center"
      >
        <Receipt class="mx-auto mb-3 h-8 w-8 text-[#737373]" />
        <p class="text-base font-bold text-[#141414]">هزینه‌ای ثبت نشده است</p>
        <p class="mt-1 text-sm text-[#525252]">
          با ثبت مخارج روزانه، گزارش سود و زیان دقیق‌تر می‌شود.
        </p>
      </div>

      <template v-else>
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs font-semibold text-[#525252]">
            {{ toPersianDigits(totalCount) }} رکورد
          </p>
          <p class="text-xs font-bold text-[#C81E1E]">
            جمع مبلغ فیلتر: {{ formatToman(totalFilteredAmount) }}
          </p>
        </div>

        <div class="overflow-hidden rounded-3xl border border-[#E5E5E5] bg-white">
          <table class="w-full text-start text-sm">
            <thead class="bg-[#FAF8F5] text-xs font-bold text-[#525252]">
              <tr>
                <th scope="col" class="px-4 py-3 text-start">تاریخ هزینه</th>
                <th scope="col" class="px-4 py-3 text-start">عنوان</th>
                <th scope="col" class="px-4 py-3 text-start">دسته‌بندی</th>
                <th scope="col" class="px-4 py-3 text-start">مبلغ</th>
                <th scope="col" class="px-4 py-3 text-start">ثبت‌کننده</th>
                <th scope="col" class="px-4 py-3 text-start">توضیحات</th>
                <th scope="col" class="px-4 py-3 text-start">عملیات</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="expense in expenses"
                :key="expense.id"
                class="border-t border-[#E5E5E5] transition-colors hover:bg-[#FAF8F5]"
              >
                <td dir="ltr" class="px-4 py-3 text-end text-xs font-mono text-[#525252]">
                  {{ expense.expense_date }}
                </td>
                <td class="px-4 py-3 text-xs font-bold text-[#141414]">{{ expense.title }}</td>
                <td class="px-4 py-3">
                  <span class="inline-flex rounded-full bg-[#F3F1ED] px-3 py-1 text-xs font-bold text-[#525252]">
                    {{ EXPENSE_CATEGORY_LABELS[expense.category] }}
                  </span>
                </td>
                <td class="px-4 py-3 text-xs font-extrabold text-[#C81E1E]">
                  {{ formatToman(expense.amount) }}
                </td>
                <td class="px-4 py-3 text-xs text-[#525252]">
                  {{ expense.recorded_by_name || expense.recorded_by_phone || '—' }}
                </td>
                <td class="px-4 py-3 text-xs text-[#525252]">{{ expense.notes || '—' }}</td>
                <td class="px-4 py-3">
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      class="touch-target rounded-full border border-[#E5E5E5] px-3 py-1.5 text-xs font-bold text-[#141414] transition-colors hover:border-[#C81E1E] hover:text-[#C81E1E]"
                      @click="openEditDialog(expense)"
                    >
                      ویرایش
                    </button>
                    <button
                      type="button"
                      class="touch-target inline-flex items-center gap-1 rounded-full border border-[#E5E5E5] px-3 py-1.5 text-xs font-bold text-[#C81E1E] transition-colors hover:border-[#C81E1E]"
                      @click="openDeleteDialog(expense)"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </td>
              </tr>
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

      <dialog
        ref="expenseDialogRef"
        closedby="any"
        aria-labelledby="expense-dialog-title"
        class="modal-top-layer m-auto w-full max-w-xl rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
      >
        <div class="max-h-[90vh] overflow-y-auto p-6 sm:p-8">
          <h2 id="expense-dialog-title" class="mb-5 text-xl font-extrabold">
            {{ editingExpenseId !== null ? 'ویرایش هزینه' : 'ثبت هزینه جدید' }}
          </h2>

          <form class="space-y-4 text-sm" @submit.prevent="saveExpense">
            <div>
              <label for="ef-title" class="mb-1 block font-semibold">عنوان *</label>
              <input
                id="ef-title"
                v-model="expenseForm.title"
                type="text"
                required
                maxlength="150"
                placeholder="مثلاً خرید گوشت چرخ‌کرده"
                class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5"
              />
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label for="ef-category" class="mb-1 block font-semibold">دسته‌بندی</label>
                <AnimatedDropdown
                  id="ef-category"
                  v-model="expenseForm.category"
                  :options="formCategoryOptions"
                  label="دسته‌بندی"
                  variant="soft"
                  block
                  class="py-2.5"
                />
              </div>

              <div>
                <label for="ef-amount" class="mb-1 block font-semibold">مبلغ (تومان) *</label>
                <input
                  id="ef-amount"
                  v-model.number="expenseForm.amount"
                  type="number"
                  min="1"
                  step="1"
                  dir="ltr"
                  required
                  class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5"
                />
              </div>
            </div>

            <div class="sm:w-1/2">
              <DatePicker
                id="ef-date"
                v-model="expenseForm.expense_date"
                label="تاریخ هزینه"
                :max="todayIso"
                :clearable="false"
              />
            </div>

            <div>
              <label for="ef-notes" class="mb-1 block font-semibold">توضیحات</label>
              <textarea
                id="ef-notes"
                v-model="expenseForm.notes"
                rows="3"
                class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5"
              />
            </div>

            <div class="flex justify-end gap-2 pt-3">
              <button
                type="button"
                class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2.5 font-semibold"
                @click="closeExpenseDialog"
              >
                انصراف
              </button>
              <button
                type="submit"
                :disabled="saving"
                class="touch-target rounded-full bg-[#C81E1E] px-7 py-2.5 font-bold text-white disabled:opacity-60"
              >
                {{ saving ? 'در حال ذخیره...' : 'ذخیره هزینه' }}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      <dialog
        ref="deleteDialogRef"
        closedby="any"
        aria-labelledby="delete-expense-title"
        class="modal-top-layer m-auto w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
      >
        <div class="p-6 sm:p-7">
          <h2 id="delete-expense-title" class="text-lg font-extrabold">حذف هزینه</h2>
          <p class="mt-2 text-xs leading-6 text-[#525252]">
            آیا از حذف هزینه
            <bdi class="font-bold">{{ expenseToDelete?.title }}</bdi>
            مطمئن هستید؟ این رکورد از گزارش‌های مالی حذف می‌شود.
          </p>
          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="touch-target rounded-full border border-[#E5E5E5] bg-white px-5 py-2 text-xs font-semibold"
              @click="closeDeleteDialog"
            >
              انصراف
            </button>
            <button
              type="button"
              :disabled="deleting"
              class="touch-target rounded-full bg-[#C81E1E] px-6 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60"
              @click="confirmDeleteExpense"
            >
              {{ deleting ? 'در حال حذف...' : 'تأیید حذف' }}
            </button>
          </div>
        </div>
      </dialog>
    </template>
  </div>
</template>
