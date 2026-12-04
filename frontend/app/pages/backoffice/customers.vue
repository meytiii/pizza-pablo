<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import {
  Ban,
  Crown,
  Filter,
  Gift,
  MapPin,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import AdminTableSkeleton from '~/components/skeletons/AdminTableSkeleton.vue'
import AdminCardSkeleton from '~/components/skeletons/AdminCardSkeleton.vue'
import { backofficeApi } from '~/api'
import type {
  Customer360Detail,
  CustomerListParams,
  CustomerListRow,
  CustomerRewardBackoffice,
  ProductAdmin,
  RewardTemplateAdmin,
} from '~/types'
import { useStaffRole } from '~/composables/useStaffRole'

definePageMeta({
  backoffice: {
    title: 'مدیریت مشتریان (CRM 360)',
    subtitle: 'سوابق خرید، نشانی‌ها، مسدودسازی و یادداشت‌های داخلی کارکنان',
  },
})


const { formatDateTime, formatToman, toPersianDigits } = usePersian()
const { canManage } = useStaffRole()

const customers = ref<CustomerListRow[]>([])
const products = ref<ProductAdmin[]>([])
const rewardTemplates = ref<RewardTemplateAdmin[]>([])
const loading = ref(true)
const searchQuery = ref('')
const blockedFilter = ref<'' | 'true' | 'false'>('')
const showAdvancedFilters = ref(false)

const segFilters = reactive({
  has_subscription: '' as '' | 'true' | 'false',
  min_orders: '' as string,
  max_orders: '' as string,
  min_total_spent: '' as string,
  min_avg_orders_per_month: '' as string,
  min_aov: '' as string,
  product_id: '' as string,
  min_product_purchases: '' as string,
  inactive_days: '' as string,
})

const blockedFilterOptions: Array<{ value: '' | 'true' | 'false'; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'false', label: 'عادی' },
  { value: 'true', label: 'مسدودشده' },
]

const subscriptionOptions: Array<{ value: '' | 'true' | 'false'; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'true', label: 'دارای کد VIP' },
  { value: 'false', label: 'بدون کد VIP' },
]

const purchasedProductOptions = computed(() => [
  { value: '', label: 'همه' },
  ...products.value.map(product => ({ value: String(product.id), label: product.name })),
])

const rewardTemplateOptions = computed(() =>
  rewardTemplates.value.map(template => ({ value: template.id, label: template.title })),
)

const selectedCustomer = ref<Customer360Detail | null>(null)
const customerRewards = ref<CustomerRewardBackoffice[]>([])
const loadingDetail = ref(false)
const editableName = ref('')
const newNoteText = ref('')
const savingCustomer = ref(false)
const issuingSub = ref(false)
const revokingRewardId = ref<number | null>(null)
const assigningQuickReward = ref(false)
const quickRewardForm = reactive({
  template_id: 0,
  duration_days: 30,
  max_uses: 1 as number | null,
  send_sms: false,
})
const savingNote = ref(false)

function buildListParams(): CustomerListParams {
  const params: CustomerListParams = {
    search: searchQuery.value.trim() || undefined,
    is_blocked: blockedFilter.value === '' ? undefined : blockedFilter.value === 'true',
    has_subscription:
      segFilters.has_subscription === '' ? undefined : segFilters.has_subscription === 'true',
    limit: 50,
  }
  if (segFilters.min_orders !== '') params.min_orders = Number(segFilters.min_orders)
  if (segFilters.max_orders !== '') params.max_orders = Number(segFilters.max_orders)
  if (segFilters.min_total_spent !== '') params.min_total_spent = Number(segFilters.min_total_spent)
  if (segFilters.min_avg_orders_per_month !== '') {
    params.min_avg_orders_per_month = Number(segFilters.min_avg_orders_per_month)
  }
  if (segFilters.min_aov !== '') params.min_aov = Number(segFilters.min_aov)
  if (segFilters.product_id !== '') params.product_id = Number(segFilters.product_id)
  if (segFilters.min_product_purchases !== '') {
    params.min_product_purchases = Number(segFilters.min_product_purchases)
  }
  if (segFilters.inactive_days !== '') params.inactive_days = Number(segFilters.inactive_days)
  return params
}

function resetSegmentationFilters() {
  segFilters.has_subscription = ''
  segFilters.min_orders = ''
  segFilters.max_orders = ''
  segFilters.min_total_spent = ''
  segFilters.min_avg_orders_per_month = ''
  segFilters.min_aov = ''
  segFilters.product_id = ''
  segFilters.min_product_purchases = ''
  segFilters.inactive_days = ''
  void fetchCustomers()
}

function goAssignCurrentSegment() {
  const query: Record<string, string> = { assign: 'segment' }
  if (segFilters.has_subscription) query.has_subscription = segFilters.has_subscription
  if (segFilters.min_orders) query.min_orders = segFilters.min_orders
  if (segFilters.max_orders) query.max_orders = segFilters.max_orders
  if (segFilters.min_total_spent) query.min_total_spent = segFilters.min_total_spent
  if (segFilters.min_avg_orders_per_month) {
    query.min_avg_orders_per_month = segFilters.min_avg_orders_per_month
  }
  if (segFilters.min_aov) query.min_aov = segFilters.min_aov
  if (segFilters.product_id) query.product_id = segFilters.product_id
  if (segFilters.min_product_purchases) {
    query.min_product_purchases = segFilters.min_product_purchases
  }
  if (segFilters.inactive_days) query.inactive_days = segFilters.inactive_days
  void navigateTo({ path: '/backoffice/rewards', query })
}

async function fetchCustomers() {
  loading.value = true
  try {
    const res = await backofficeApi.crm.listCustomers(buildListParams())
    customers.value = res.results
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در دریافت لیست مشتریان')
  } finally {
    loading.value = false
  }
}

async function selectCustomer(id: number) {
  loadingDetail.value = true
  try {
    const [detail, rws] = await Promise.all([
      backofficeApi.crm.getCustomer360(id),
      backofficeApi.crm.listCustomerRewards(id),
    ])
    selectedCustomer.value = detail
    customerRewards.value = rws
    editableName.value = detail.full_name
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در دریافت پرونده مشتری')
  } finally {
    loadingDetail.value = false
  }
}

async function handleIssueSubscription() {
  if (!selectedCustomer.value) return
  issuingSub.value = true
  try {
    const updated = await backofficeApi.crm.issueSubscription(selectedCustomer.value.id)
    toast.success(`کد اشتراک ${updated.subscription_code} صادر شد`)
    await Promise.all([selectCustomer(selectedCustomer.value.id), fetchCustomers()])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در صدور کد اشتراک')
  } finally {
    issuingSub.value = false
  }
}

async function handleQuickAssignReward() {
  if (!selectedCustomer.value || !quickRewardForm.template_id) return
  assigningQuickReward.value = true
  try {
    await backofficeApi.rewards.assignReward({
      template_id: quickRewardForm.template_id,
      customer_ids: [selectedCustomer.value.id],
      duration_days: Math.max(1, Number(quickRewardForm.duration_days) || 30),
      max_uses:
        quickRewardForm.max_uses && Number(quickRewardForm.max_uses) > 0
          ? Number(quickRewardForm.max_uses)
          : null,
      send_sms: quickRewardForm.send_sms,
    })
    toast.success('جایزه به مشتری اختصاص یافت')
    await Promise.all([selectCustomer(selectedCustomer.value.id), fetchCustomers()])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'اختصاص جایزه ناموفق بود')
  } finally {
    assigningQuickReward.value = false
  }
}

async function handleRevokeReward(rewardId: number) {
  if (!selectedCustomer.value) return
  revokingRewardId.value = rewardId
  try {
    await backofficeApi.rewards.revokeCustomerReward(rewardId)
    toast.success('جایزه مشتری لغو شد')
    await Promise.all([selectCustomer(selectedCustomer.value.id), fetchCustomers()])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'لغو جایزه ناموفق بود')
  } finally {
    revokingRewardId.value = null
  }
}

async function saveCustomerName() {
  if (!selectedCustomer.value) return
  savingCustomer.value = true
  try {
    await backofficeApi.crm.updateCustomer(selectedCustomer.value.id, {
      full_name: editableName.value.trim(),
    })
    await Promise.all([selectCustomer(selectedCustomer.value.id), fetchCustomers()])
    toast.success('نام مشتری به‌روزرسانی شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در ذخیره اطلاعات مشتری')
  } finally {
    savingCustomer.value = false
  }
}

async function toggleBlockCustomer() {
  if (!selectedCustomer.value) return
  savingCustomer.value = true
  const willBlock = !selectedCustomer.value.is_blocked
  try {
    await backofficeApi.crm.updateCustomer(selectedCustomer.value.id, {
      is_blocked: willBlock,
    })
    await Promise.all([selectCustomer(selectedCustomer.value.id), fetchCustomers()])
    toast.success(willBlock ? 'حساب مشتری مسدود شد' : 'محدودیت مشتری برداشته شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تغییر وضعیت مشتری ناموفق بود')
  } finally {
    savingCustomer.value = false
  }
}

async function addNote() {
  if (!selectedCustomer.value || !newNoteText.value.trim()) return
  savingNote.value = true
  try {
    await backofficeApi.crm.createCustomerNote(selectedCustomer.value.id, newNoteText.value.trim())
    newNoteText.value = ''
    await selectCustomer(selectedCustomer.value.id)
    toast.success('یادداشت داخلی ثبت شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ثبت یادداشت ناموفق بود')
  } finally {
    savingNote.value = false
  }
}

async function removeNote(noteId: number) {
  if (!selectedCustomer.value) return
  try {
    await backofficeApi.crm.deleteCustomerNote(selectedCustomer.value.id, noteId)
    await selectCustomer(selectedCustomer.value.id)
    toast.success('یادداشت حذف شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'حذف یادداشت ناموفق بود')
  }
}

onMounted(async () => {
  await fetchCustomers()
  try {
    const [prodRes, tplRes] = await Promise.all([
      backofficeApi.catalog.listProducts({ limit: 200 }),
      backofficeApi.rewards.listTemplates({ is_active: true, limit: 100 }),
    ])
    products.value = prodRes.results
    rewardTemplates.value = tplRes.results
    if (tplRes.results.length > 0) {
      quickRewardForm.template_id = tplRes.results[0]!.id
      quickRewardForm.duration_days = tplRes.results[0]!.default_duration_days
      quickRewardForm.max_uses = tplRes.results[0]!.default_max_uses
    }
  } catch {
    rewardTemplates.value = []
  }
})

useHead({
  title: 'مشتریان (CRM) | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div>
    <div>
      <div class="grid gap-6 lg:grid-cols-12">
        <section class="space-y-4 lg:col-span-5">
          <form class="space-y-3 rounded-2xl border border-[#E5E5E5] bg-white p-3.5" @submit.prevent="fetchCustomers">
            <div class="flex flex-wrap gap-2">
              <div class="relative min-w-44 flex-1">
                <label for="crm-search" class="visually-hidden">جستجوی مشتری</label>
                <input
                  id="crm-search"
                  v-model="searchQuery"
                  type="search"
                  placeholder="موبایل، نام یا کد اشتراک (مثلاً 1001)..."
                  class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] py-2 ps-3 pe-9 text-sm"
                />
                <Search class="pointer-events-none absolute top-2.5 end-3 h-4 w-4 text-[#525252]" />
              </div>
              <div>
                <label for="crm-blocked-filter" class="visually-hidden">فیلتر وضعیت</label>
                <AnimatedDropdown
                  id="crm-blocked-filter"
                  v-model="blockedFilter"
                  :options="blockedFilterOptions"
                  label="فیلتر وضعیت"
                  variant="soft"
                  class="py-2"
                  @change="fetchCustomers"
                />
              </div>
              <button
                type="button"
                @click="showAdvancedFilters = !showAdvancedFilters"
                class="touch-target inline-flex items-center gap-1 rounded-xl border border-[#E5E5E5] bg-[#FAF8F5] px-3 py-2 text-xs font-bold text-[#141414] hover:border-[#C81E1E]"
              >
                <Filter class="h-3.5 w-3.5" aria-hidden="true" />
                <span>سگمنت</span>
              </button>
              <button
                type="submit"
                class="touch-target rounded-xl bg-[#C81E1E] px-4 py-2 text-xs font-bold text-white"
              >
                جستجو
              </button>
            </div>

            <div v-if="showAdvancedFilters" class="space-y-3 border-t border-[#E5E5E5] pt-3 text-xs">
              <div class="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label for="seg-sub" class="mb-1 block font-semibold text-[#525252]">وضعیت اشتراک VIP</label>
                  <AnimatedDropdown
                    id="seg-sub"
                    v-model="segFilters.has_subscription"
                    :options="subscriptionOptions"
                    label="وضعیت اشتراک VIP"
                    size="sm"
                    variant="soft"
                    block
                    class="py-2"
                  />
                </div>
                <div>
                  <label for="seg-inactive" class="mb-1 block font-semibold text-[#525252]">روزهای بدون خرید</label>
                  <input id="seg-inactive" v-model="segFilters.inactive_days" type="number" min="1" dir="ltr" placeholder="مثلاً 30" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
                </div>
                <div>
                  <label for="seg-min-ord" class="mb-1 block font-semibold text-[#525252]">حداقل سفارش پرداخت‌شده</label>
                  <input id="seg-min-ord" v-model="segFilters.min_orders" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
                </div>
                <div>
                  <label for="seg-max-ord" class="mb-1 block font-semibold text-[#525252]">حداکثر سفارش پرداخت‌شده</label>
                  <input id="seg-max-ord" v-model="segFilters.max_orders" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
                </div>
                <div>
                  <label for="seg-min-spent" class="mb-1 block font-semibold text-[#525252]">حداقل کل خرید (تومان)</label>
                  <input id="seg-min-spent" v-model="segFilters.min_total_spent" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
                </div>
                <div>
                  <label for="seg-min-aov" class="mb-1 block font-semibold text-[#525252]">حداقل میانگین سبد</label>
                  <input id="seg-min-aov" v-model="segFilters.min_aov" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
                </div>
                <div>
                  <label for="seg-min-monthly" class="mb-1 block font-semibold text-[#525252]">حداقل سفارش ماهانه</label>
                  <input id="seg-min-monthly" v-model="segFilters.min_avg_orders_per_month" type="number" step="0.1" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
                </div>
                <div>
                  <label for="seg-prod" class="mb-1 block font-semibold text-[#525252]">خریدار محصول</label>
                  <AnimatedDropdown
                    id="seg-prod"
                    v-model="segFilters.product_id"
                    :options="purchasedProductOptions"
                    label="خریدار محصول"
                    size="sm"
                    variant="soft"
                    block
                    class="py-2"
                  />
                </div>
                <div>
                  <label for="seg-prod-cnt" class="mb-1 block font-semibold text-[#525252]">حداقل دفعات خرید محصول</label>
                  <input id="seg-prod-cnt" v-model="segFilters.min_product_purchases" type="number" min="1" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex items-center gap-2">
                  <button type="submit" class="touch-target rounded-full bg-[#C81E1E] px-4 py-1.5 font-bold text-white">
                    اعمال فیلترها
                  </button>
                  <button type="button" @click="resetSegmentationFilters" class="touch-target rounded-full border border-[#E5E5E5] px-3 py-1.5 font-semibold text-[#525252]">
                    پاک‌کردن
                  </button>
                </div>
                <button
                  type="button"
                  @click="goAssignCurrentSegment"
                  class="touch-target inline-flex items-center gap-1 rounded-full bg-[#141414] px-3.5 py-1.5 font-bold text-white hover:bg-[#C81E1E]"
                >
                  <Gift class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>اعطای جایزه به فیلتر فعلی</span>
                </button>
              </div>
            </div>
          </form>

          <AdminTableSkeleton v-if="loading" :rows="4" flush label="در حال دریافت مشتریان" />

          <div v-else-if="customers.length === 0" class="rounded-2xl border border-[#E5E5E5] bg-white p-8 text-center text-sm text-[#525252]">
            مشتری مطابق جستجو یافت نشد.
          </div>

          <div v-else class="space-y-2">
            <button
              v-for="cust in customers"
              :key="cust.id"
              type="button"
              class="touch-target flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-start transition-colors"
              :class="
                selectedCustomer?.id === cust.id
                  ? 'border-[#C81E1E] bg-[#FAF8F5]'
                  : 'border-[#E5E5E5] bg-white hover:bg-[#F3F1ED]'
              "
              @click="selectCustomer(cust.id)"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <p class="font-bold text-[#141414]">{{ cust.full_name || 'بدون نام' }}</p>
                  <span
                    v-if="cust.subscription_code"
                    dir="ltr"
                    class="rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#92400E]"
                  >
                    {{ cust.subscription_code }}
                  </span>
                </div>
                <p dir="ltr" class="mt-0.5 text-xs font-semibold text-[#525252]">
                  {{ toPersianDigits(cust.phone) }}
                </p>
                <p class="mt-1 text-[11px] text-[#737373]">
                  {{ toPersianDigits(cust.paid_orders_count) }} سفارش · {{ formatToman(cust.total_spent) }}
                  <span v-if="cust.active_rewards_count > 0" class="text-[#15803D] font-semibold">
                    · {{ toPersianDigits(cust.active_rewards_count) }} جایزه فعال
                  </span>
                </p>
              </div>
              <span
                class="shrink-0 rounded-full px-3 py-1 text-xs font-bold"
                :class="cust.is_blocked ? 'bg-[#FEF2F2] text-[#C81E1E]' : 'bg-[#EDF7ED] text-[#1E5E22]'"
              >
                {{ cust.is_blocked ? 'مسدود' : 'عادی' }}
              </span>
            </button>
          </div>
        </section>

        <section class="lg:col-span-7">
          <AdminCardSkeleton v-if="loadingDetail" />

          <div
            v-else-if="!selectedCustomer"
            class="flex min-h-72 flex-col items-center justify-center rounded-3xl border border-[#E5E5E5] bg-white p-10 text-center"
          >
            <User class="mb-3 h-10 w-10 text-[#525252]" />
            <p class="text-base font-bold text-[#141414]">یک مشتری را از فهرست انتخاب کنید</p>
            <p class="mt-1 text-xs text-[#525252]">پرونده کامل شامل آمار خرید، نشانی‌ها و یادداشت‌ها اینجا نمایش داده می‌شود.</p>
          </div>

          <div v-else class="space-y-6 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
            <div class="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E5E5] pb-4">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-xl font-extrabold text-[#141414]">
                    {{ selectedCustomer.full_name || 'مشتری پیتزا پابلو' }}
                  </h2>
                  <span
                    v-if="selectedCustomer.subscription_code"
                    dir="ltr"
                    class="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-3 py-0.5 text-xs font-bold text-[#92400E]"
                  >
                    <Crown class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{{ selectedCustomer.subscription_code }}</span>
                  </span>
                </div>
                <p dir="ltr" class="mt-0.5 text-sm font-semibold text-[#525252]">
                  {{ toPersianDigits(selectedCustomer.phone) }}
                </p>
                <p class="mt-1 text-xs text-[#737373]">
                  عضویت: {{ formatDateTime(selectedCustomer.date_joined) }}
                  <span v-if="selectedCustomer.subscription_issued_at">
                    · صدور VIP: {{ formatDateTime(selectedCustomer.subscription_issued_at) }}
                  </span>
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button
                  v-if="!selectedCustomer.subscription_code"
                  type="button"
                  :disabled="issuingSub"
                  @click="handleIssueSubscription"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#FFFBEB] px-4 py-2 text-xs font-bold text-[#92400E] hover:bg-[#F59E0B] hover:text-white transition-colors disabled:opacity-50"
                >
                  <Crown class="h-4 w-4" aria-hidden="true" />
                  <span>{{ issuingSub ? 'در حال صدور...' : 'صدور کد اشتراک VIP' }}</span>
                </button>
                <button
                  v-if="canManage"
                  type="button"
                  :disabled="savingCustomer"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors"
                  :class="
                    selectedCustomer.is_blocked
                      ? 'bg-[#EDF7ED] text-[#1E5E22] hover:bg-[#1E5E22] hover:text-white'
                      : 'bg-[#FEF2F2] text-[#C81E1E] hover:bg-[#C81E1E] hover:text-white'
                  "
                  @click="toggleBlockCustomer"
                >
                  <ShieldCheck v-if="selectedCustomer.is_blocked" class="h-4 w-4" />
                  <ShieldAlert v-else class="h-4 w-4" />
                  <span>{{ selectedCustomer.is_blocked ? 'رفع مسدودیت' : 'مسدودسازی مشتری' }}</span>
                </button>
              </div>
            </div>

            <div class="grid gap-3 sm:grid-cols-4">
              <div class="rounded-2xl bg-[#F3F1ED] p-4">
                <p class="text-xs text-[#525252]">سفارش‌های پرداخت‌شده</p>
                <p class="mt-1 text-lg font-extrabold text-[#141414]">
                  {{ toPersianDigits(selectedCustomer.paid_orders_count) }}
                  <span class="text-xs font-normal text-[#525252]">
                    (کل {{ toPersianDigits(selectedCustomer.orders_count) }})
                  </span>
                </p>
              </div>
              <div class="rounded-2xl bg-[#F3F1ED] p-4">
                <p class="text-xs text-[#525252]">مجموع خرید</p>
                <p class="mt-1 text-lg font-extrabold text-[#C81E1E]">
                  {{ formatToman(selectedCustomer.total_spent) }}
                </p>
              </div>
              <div class="rounded-2xl bg-[#F3F1ED] p-4">
                <p class="text-xs text-[#525252]">میانگین ماهانه</p>
                <p class="mt-1 text-lg font-extrabold text-[#141414]">
                  {{ toPersianDigits(selectedCustomer.avg_orders_per_month) }}
                </p>
              </div>
              <div class="rounded-2xl bg-[#F3F1ED] p-4">
                <p class="text-xs text-[#525252]">جوایز فعال</p>
                <p class="mt-1 text-lg font-extrabold text-[#15803D]">
                  {{ toPersianDigits(selectedCustomer.active_rewards_count) }}
                </p>
              </div>
            </div>

            <form v-if="canManage" class="flex flex-wrap items-end gap-3" @submit.prevent="saveCustomerName">
              <div class="flex-1">
                <label for="cust-edit-name" class="mb-1 block text-xs font-semibold text-[#525252]">
                  ویرایش نام و نام خانوادگی
                </label>
                <input
                  id="cust-edit-name"
                  v-model="editableName"
                  type="text"
                  class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                :disabled="savingCustomer"
                class="touch-target rounded-full bg-[#C81E1E] px-5 py-2.5 text-xs font-bold text-white"
              >
                ذخیره نام
              </button>
            </form>

            <div>
              <h3 class="mb-2 text-sm font-bold text-[#141414]">نشانی‌های ثبت‌شده</h3>
              <p v-if="selectedCustomer.addresses.length === 0" class="text-xs text-[#525252]">
                نشانی ثبت نشده است.
              </p>
              <ul v-else class="space-y-2">
                <li
                  v-for="addr in selectedCustomer.addresses"
                  :key="addr.id"
                  class="flex items-start gap-2 rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-3 text-xs"
                >
                  <MapPin class="mt-0.5 h-4 w-4 shrink-0 text-[#C81E1E]" />
                  <div>
                    <p class="font-bold text-[#141414]">
                      {{ addr.title || 'نشانی' }}
                      <span v-if="addr.is_out_of_zone" class="me-1 rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[#C2410C]">
                        خارج از محدوده
                      </span>
                    </p>
                    <p class="mt-0.5 text-[#525252]">{{ addr.address_text }}</p>
                  </div>
                </li>
              </ul>
            </div>

            <div class="border-t border-[#E5E5E5] pt-4 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-sm font-bold text-[#141414]">جوایز و تشویقی‌های مشتری</h3>
                <span class="text-xs text-[#525252]">
                  آخرین سفارش: {{ selectedCustomer.last_order_at ? formatDateTime(selectedCustomer.last_order_at) : 'ثبت نشده' }}
                </span>
              </div>

              <form
                v-if="canManage && rewardTemplates.length > 0"
                class="grid gap-2.5 rounded-2xl border border-[#E5E5E5] bg-[#FAF8F5] p-3.5 text-xs sm:grid-cols-4"
                @submit.prevent="handleQuickAssignReward"
              >
                <div class="sm:col-span-2">
                  <label for="qr-tpl" class="mb-1 block font-semibold text-[#525252]">اعطای سریع جایزه</label>
                  <AnimatedDropdown
                    id="qr-tpl"
                    v-model.number="quickRewardForm.template_id"
                    :options="rewardTemplateOptions"
                    label="اعطای سریع جایزه"
                    size="sm"
                    block
                    class="py-2"
                  />
                </div>
                <div>
                  <label for="qr-days" class="mb-1 block font-semibold text-[#525252]">اعتبار (روز)</label>
                  <input id="qr-days" v-model.number="quickRewardForm.duration_days" type="number" min="1" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-white px-3 py-2" />
                </div>
                <div class="flex items-end">
                  <button
                    type="submit"
                    :disabled="assigningQuickReward"
                    class="touch-target flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#141414] px-3 py-2 font-bold text-white hover:bg-[#C81E1E]"
                  >
                    <Send class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>اعطا</span>
                  </button>
                </div>
              </form>

              <p v-if="customerRewards.length === 0" class="text-xs text-[#525252]">
                هنوز جایزه‌ای برای این مشتری ثبت نشده است.
              </p>

              <ul v-else class="space-y-2">
                <li
                  v-for="rw in customerRewards"
                  :key="rw.id"
                  class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-3 text-xs"
                >
                  <div>
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-bold text-[#141414]">{{ rw.template_title }}</span>
                      <span
                        class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        :class="rw.is_usable ? 'bg-[#EDF7ED] text-[#1E5E22]' : 'bg-white text-[#525252]'"
                      >
                        {{ rw.state }}
                      </span>
                    </div>
                    <p class="mt-1 text-[#525252]">
                      استفاده: {{ toPersianDigits(rw.uses_count) }} از {{ rw.max_uses ? toPersianDigits(rw.max_uses) : 'نامحدود' }}
                      · انقضا: {{ formatDateTime(rw.valid_until) }}
                    </p>
                  </div>
                  <button
                    v-if="rw.is_active && canManage"
                    type="button"
                    :disabled="revokingRewardId === rw.id"
                    @click="handleRevokeReward(rw.id)"
                    class="touch-target inline-flex items-center gap-1 rounded-full border border-[#C81E1E]/25 bg-white px-3 py-1.5 font-bold text-[#C81E1E] hover:bg-[#C81E1E] hover:text-white"
                  >
                    <Ban class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>لغو</span>
                  </button>
                </li>
              </ul>
            </div>

            <div class="border-t border-[#E5E5E5] pt-4">
              <h3 class="mb-3 text-sm font-bold text-[#141414]">یادداشت‌های داخلی کارکنان</h3>
              <form class="mb-4 flex flex-col gap-2 sm:flex-row" @submit.prevent="addNote">
                <label for="cust-note-input" class="visually-hidden">متن یادداشت جدید</label>
                <input
                  id="cust-note-input"
                  v-model="newNoteText"
                  type="text"
                  placeholder="یادداشت جدید درباره مشتری..."
                  class="flex-1 rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  :disabled="savingNote || !newNoteText.trim()"
                  class="touch-target rounded-full bg-[#C81E1E] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  ثبت یادداشت
                </button>
              </form>

              <ul v-if="selectedCustomer.notes.length > 0" class="space-y-2">
                <li
                  v-for="note in selectedCustomer.notes"
                  :key="note.id"
                  class="flex items-start justify-between gap-3 rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-3 text-xs"
                >
                  <div>
                    <p class="font-semibold text-[#141414]">{{ note.text }}</p>
                    <p class="mt-1 text-[#737373]">
                      ثبت‌شده در {{ formatDateTime(note.created_at) }}
                      <span v-if="note.author_phone" dir="ltr">({{ toPersianDigits(note.author_phone) }})</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    class="touch-target rounded-lg p-1.5 text-[#C81E1E] hover:bg-[#FEF2F2]"
                    aria-label="حذف یادداشت"
                    @click="removeNote(note.id)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
