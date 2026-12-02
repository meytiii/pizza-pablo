<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Edit3, Gift, Plus, Send, Trash2, Users } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeReload } from '~/composables/useBackofficeReload'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import AdminCardSkeleton from '~/components/skeletons/AdminCardSkeleton.vue'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import { backofficeApi } from '~/services/api'
import type {
  CustomerListParams,
  CustomerListRow,
  ProductAdmin,
  RewardAssignPayload,
  RewardDiscountType,
  RewardTemplateAdmin,
  RewardTemplateWritePayload,
  RewardType,
} from '~/types'

definePageMeta({
  backoffice: {
    title: 'باشگاه جوایز و تشویقی‌های مشتریان',
    subtitle: 'ساخت قالب‌های جایزه، ارسال رایگان، هدیه محصول و اعطای گروهی به مشتریان هدف',
  },
})

useBackofficeReload(loadData)

const route = useRoute()
const { formatDateTime, formatToman, toPersianDigits } = usePersian()

const templates = ref<RewardTemplateAdmin[]>([])
const products = ref<ProductAdmin[]>([])
const customers = ref<CustomerListRow[]>([])
const loading = ref(true)
const activeFilter = ref<'all' | 'active' | 'inactive'>('all')

const templateDialogRef = ref<HTMLDialogElement | null>(null)
const assignDialogRef = ref<HTMLDialogElement | null>(null)
useDialogLightDismiss(templateDialogRef, () => closeTemplateDialog())
useDialogLightDismiss(assignDialogRef, () => closeAssignDialog())

const editingTemplateId = ref<number | null>(null)
const savingTemplate = ref(false)
const templateForm = reactive({
  title: '',
  description: '',
  reward_type: 'PERCENTAGE_DISCOUNT' as RewardType,
  discount_type: 'PERCENTAGE' as RewardDiscountType,
  discount_value: 15,
  max_discount_amount: null as number | null,
  target_product: null as number | null,
  free_quantity: 1,
  min_order_amount: 0,
  default_duration_days: 30,
  default_max_uses: 1 as number | null,
  is_active: true,
})

const assignTemplate = ref<RewardTemplateAdmin | null>(null)
const assignMode = ref<'customers' | 'filters'>('filters')
const selectedCustomerIds = ref<number[]>([])
const assigning = ref(false)
const assignForm = reactive({
  template_id: 0,
  duration_days: 30,
  max_uses: 1 as number | null,
  send_sms: false,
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

const rewardTypeLabels: Record<RewardType, string> = {
  FREE_DELIVERY: 'ارسال رایگان',
  PERCENTAGE_DISCOUNT: 'تخفیف درصدی روی سفارش',
  FIXED_DISCOUNT: 'تخفیف مبلغی ثابت',
  PRODUCT_DISCOUNT: 'تخفیف روی محصول مشخص',
  FREE_PRODUCT: 'محصول رایگان (هدیه)',
}

const rewardTypeOptions = (Object.keys(rewardTypeLabels) as RewardType[]).map(type => ({
  value: type,
  label: rewardTypeLabels[type],
}))

const discountTypeOptions: Array<{ value: RewardDiscountType; label: string }> = [
  { value: 'PERCENTAGE', label: 'درصدی (٪)' },
  { value: 'FIXED', label: 'مبلغ ثابت (تومان)' },
]

const targetProductOptions = computed(() =>
  products.value.map(product => ({
    value: product.id,
    label: `${product.name} (${formatToman(product.price)})`,
  })),
)

const assignableTemplateOptions = computed(() =>
  templates.value
    .filter(template => template.is_active)
    .map(template => ({
      value: template.id,
      label: `${template.title} (${formatTemplateBenefit(template)})`,
    })),
)

const assignSubscriptionOptions: Array<{ value: '' | 'true' | 'false'; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'true', label: 'دارای کد VIP' },
  { value: 'false', label: 'بدون کد VIP' },
]

const assignProductOptions = computed(() => [
  { value: '', label: 'همه محصولات' },
  ...products.value.map(product => ({ value: String(product.id), label: product.name })),
])

const filteredTemplates = computed(() => {
  if (activeFilter.value === 'active') return templates.value.filter(t => t.is_active)
  if (activeFilter.value === 'inactive') return templates.value.filter(t => !t.is_active)
  return templates.value
})

const showDiscountFields = computed(
  () =>
    templateForm.reward_type === 'PERCENTAGE_DISCOUNT' ||
    templateForm.reward_type === 'FIXED_DISCOUNT' ||
    templateForm.reward_type === 'PRODUCT_DISCOUNT'
)

const showTargetProductField = computed(
  () =>
    templateForm.reward_type === 'PRODUCT_DISCOUNT' ||
    templateForm.reward_type === 'FREE_PRODUCT'
)

async function loadData() {
  loading.value = true
  try {
    const [tpls, prods, custs] = await Promise.all([
      backofficeApi.rewards.listTemplates({ limit: 100 }),
      backofficeApi.catalog.listProducts({ limit: 200 }),
      backofficeApi.crm.listCustomers({ limit: 100 }),
    ])
    templates.value = tpls.results
    products.value = prods.results
    customers.value = custs.results
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در بارگذاری باشگاه جوایز')
  } finally {
    loading.value = false
  }
}

function openCreateTemplateDialog() {
  editingTemplateId.value = null
  templateForm.title = ''
  templateForm.description = ''
  templateForm.reward_type = 'PERCENTAGE_DISCOUNT'
  templateForm.discount_type = 'PERCENTAGE'
  templateForm.discount_value = 15
  templateForm.max_discount_amount = 150000
  templateForm.target_product = products.value[0]?.id ?? null
  templateForm.free_quantity = 1
  templateForm.min_order_amount = 0
  templateForm.default_duration_days = 30
  templateForm.default_max_uses = 1
  templateForm.is_active = true
  templateDialogRef.value?.showModal()
}

function openEditTemplateDialog(tpl: RewardTemplateAdmin) {
  editingTemplateId.value = tpl.id
  templateForm.title = tpl.title
  templateForm.description = tpl.description
  templateForm.reward_type = tpl.reward_type
  templateForm.discount_type = tpl.discount_type
  templateForm.discount_value = tpl.discount_value
  templateForm.max_discount_amount = tpl.max_discount_amount
  templateForm.target_product = tpl.target_product
  templateForm.free_quantity = tpl.free_quantity
  templateForm.min_order_amount = tpl.min_order_amount
  templateForm.default_duration_days = tpl.default_duration_days
  templateForm.default_max_uses = tpl.default_max_uses
  templateForm.is_active = tpl.is_active
  templateDialogRef.value?.showModal()
}

async function closeTemplateDialog() {
  await closeDialogSmoothly(templateDialogRef.value)
}

async function saveTemplate() {
  if (!templateForm.title.trim()) {
    toast.error('عنوان قالب جایزه الزامی است')
    return
  }
  savingTemplate.value = true
  try {
    const payload: RewardTemplateWritePayload = {
      title: templateForm.title.trim(),
      description: templateForm.description.trim(),
      reward_type: templateForm.reward_type,
      discount_type:
        templateForm.reward_type === 'PERCENTAGE_DISCOUNT'
          ? 'PERCENTAGE'
          : templateForm.reward_type === 'FIXED_DISCOUNT'
            ? 'FIXED'
            : templateForm.discount_type,
      discount_value: showDiscountFields.value ? Number(templateForm.discount_value) || 0 : 0,
      max_discount_amount:
        templateForm.max_discount_amount && Number(templateForm.max_discount_amount) > 0
          ? Number(templateForm.max_discount_amount)
          : null,
      target_product: showTargetProductField.value ? templateForm.target_product : null,
      free_quantity: templateForm.reward_type === 'FREE_PRODUCT' ? Math.max(1, Number(templateForm.free_quantity) || 1) : 1,
      min_order_amount: Math.max(0, Number(templateForm.min_order_amount) || 0),
      default_duration_days: Math.max(1, Number(templateForm.default_duration_days) || 30),
      default_max_uses:
        templateForm.default_max_uses && Number(templateForm.default_max_uses) > 0
          ? Number(templateForm.default_max_uses)
          : null,
      is_active: templateForm.is_active,
    }
    if (editingTemplateId.value !== null) {
      await backofficeApi.rewards.updateTemplate(editingTemplateId.value, payload)
      toast.success('قالب جایزه ویرایش شد')
    } else {
      await backofficeApi.rewards.createTemplate(payload)
      toast.success('قالب جایزه جدید ساخته شد')
    }
    await closeTemplateDialog()
    await loadData()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ذخیره قالب ناموفق بود')
  } finally {
    savingTemplate.value = false
  }
}

async function deleteTemplate(tpl: RewardTemplateAdmin) {
  try {
    await backofficeApi.rewards.deleteTemplate(tpl.id)
    toast.success(`قالب «${tpl.title}» حذف شد`)
    await loadData()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'حذف قالب ناموفق بود')
  }
}

function openAssignDialog(tpl: RewardTemplateAdmin) {
  assignTemplate.value = tpl
  assignForm.template_id = tpl.id
  assignForm.duration_days = tpl.default_duration_days
  assignForm.max_uses = tpl.default_max_uses
  assignForm.send_sms = false
  assignMode.value = 'filters'
  selectedCustomerIds.value = []
  assignForm.has_subscription = ''
  assignForm.min_orders = ''
  assignForm.max_orders = ''
  assignForm.min_total_spent = ''
  assignForm.min_avg_orders_per_month = ''
  assignForm.min_aov = ''
  assignForm.product_id = ''
  assignForm.min_product_purchases = ''
  assignForm.inactive_days = ''
  assignDialogRef.value?.showModal()
}

async function closeAssignDialog() {
  await closeDialogSmoothly(assignDialogRef.value)
}

function buildFilterPayload(): Omit<CustomerListParams, 'limit' | 'offset'> {
  const filters: Omit<CustomerListParams, 'limit' | 'offset'> = {}
  if (assignForm.has_subscription !== '') {
    filters.has_subscription = assignForm.has_subscription === 'true'
  }
  if (assignForm.min_orders !== '') filters.min_orders = Number(assignForm.min_orders)
  if (assignForm.max_orders !== '') filters.max_orders = Number(assignForm.max_orders)
  if (assignForm.min_total_spent !== '') filters.min_total_spent = Number(assignForm.min_total_spent)
  if (assignForm.min_avg_orders_per_month !== '') {
    filters.min_avg_orders_per_month = Number(assignForm.min_avg_orders_per_month)
  }
  if (assignForm.min_aov !== '') filters.min_aov = Number(assignForm.min_aov)
  if (assignForm.product_id !== '') filters.product_id = Number(assignForm.product_id)
  if (assignForm.min_product_purchases !== '') {
    filters.min_product_purchases = Number(assignForm.min_product_purchases)
  }
  if (assignForm.inactive_days !== '') filters.inactive_days = Number(assignForm.inactive_days)
  return filters
}

async function submitAssign() {
  if (!assignForm.template_id) return
  const payload: RewardAssignPayload = {
    template_id: assignForm.template_id,
    duration_days: Math.max(1, Number(assignForm.duration_days) || 30),
    max_uses:
      assignForm.max_uses && Number(assignForm.max_uses) > 0
        ? Number(assignForm.max_uses)
        : null,
    send_sms: assignForm.send_sms,
  }
  if (assignMode.value === 'customers') {
    if (selectedCustomerIds.value.length === 0) {
      toast.error('حداقل یک مشتری انتخاب کنید')
      return
    }
    payload.customer_ids = [...selectedCustomerIds.value]
  } else {
    payload.filters = buildFilterPayload()
  }
  assigning.value = true
  try {
    const res = await backofficeApi.rewards.assignReward(payload)
    toast.success(
      `جایزه برای ${toPersianDigits(res.created_count)} مشتری صادر شد (انقضا: ${formatDateTime(res.valid_until)})`
    )
    await closeAssignDialog()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'اعطای جایزه ناموفق بود')
  } finally {
    assigning.value = false
  }
}

function formatTemplateBenefit(t: RewardTemplateAdmin) {
  if (t.reward_type === 'FREE_DELIVERY') return 'ارسال رایگان'
  if (t.reward_type === 'PERCENTAGE_DISCOUNT') {
    return `${toPersianDigits(t.discount_value)}٪${t.max_discount_amount ? ` (سقف ${formatToman(t.max_discount_amount)})` : ''}`
  }
  if (t.reward_type === 'FIXED_DISCOUNT') return formatToman(t.discount_value)
  if (t.reward_type === 'PRODUCT_DISCOUNT') {
    const val = t.discount_type === 'PERCENTAGE' ? `${toPersianDigits(t.discount_value)}٪` : formatToman(t.discount_value)
    return `${val} روی ${t.target_product_name || 'محصول'}`
  }
  return `${toPersianDigits(t.free_quantity)}× ${t.target_product_name || 'محصول هدیه'} رایگان`
}

onMounted(async () => {
  await loadData()
  if (route.query.assign === 'segment' && templates.value.length > 0) {
    const firstActive = templates.value.find(t => t.is_active) ?? templates.value[0]!
    openAssignDialog(firstActive)
    if (route.query.has_subscription === 'true' || route.query.has_subscription === 'false') {
      assignForm.has_subscription = route.query.has_subscription
    }
    if (route.query.min_orders) assignForm.min_orders = String(route.query.min_orders)
    if (route.query.max_orders) assignForm.max_orders = String(route.query.max_orders)
    if (route.query.min_total_spent) assignForm.min_total_spent = String(route.query.min_total_spent)
    if (route.query.min_avg_orders_per_month) assignForm.min_avg_orders_per_month = String(route.query.min_avg_orders_per_month)
    if (route.query.min_aov) assignForm.min_aov = String(route.query.min_aov)
    if (route.query.product_id) assignForm.product_id = String(route.query.product_id)
    if (route.query.min_product_purchases) assignForm.min_product_purchases = String(route.query.min_product_purchases)
    if (route.query.inactive_days) assignForm.inactive_days = String(route.query.inactive_days)
  }
})

useHead({
  title: 'باشگاه جوایز و تشویقی‌ها | پیتزا پابلو',
})
</script>

<template>
  <div>
    <div>
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E5E5E5] bg-white p-4">
          <div class="flex items-center gap-2 rounded-xl bg-[#F3F1ED] p-1">
            <button
              type="button"
              @click="activeFilter = 'all'"
              class="touch-target rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors"
              :class="activeFilter === 'all' ? 'bg-[#C81E1E] text-white' : 'text-[#525252]'"
            >
              همه قالب‌ها ({{ toPersianDigits(templates.length) }})
            </button>
            <button
              type="button"
              @click="activeFilter = 'active'"
              class="touch-target rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors"
              :class="activeFilter === 'active' ? 'bg-[#C81E1E] text-white' : 'text-[#525252]'"
            >
              فعال
            </button>
            <button
              type="button"
              @click="activeFilter = 'inactive'"
              class="touch-target rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors"
              :class="activeFilter === 'inactive' ? 'bg-[#C81E1E] text-white' : 'text-[#525252]'"
            >
              غیرفعال
            </button>
          </div>

          <button
            type="button"
            @click="openCreateTemplateDialog"
            class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-5 py-2.5 text-xs font-bold text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#991B1B] active:scale-[0.97]"
          >
            <Plus class="h-4 w-4" aria-hidden="true" />
            <span>قالب جایزه جدید</span>
          </button>
        </div>

        <div v-if="loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <AdminCardSkeleton v-for="n in 6" :key="n" :lines="3" badge facts actions />
        </div>

        <div
          v-else-if="filteredTemplates.length === 0"
          class="rounded-3xl border border-dashed border-[#E5E5E5] bg-white p-10 text-center space-y-3"
        >
          <Gift class="mx-auto h-10 w-10 text-[#737373]" aria-hidden="true" />
          <p class="text-sm font-bold text-[#141414]">قالب جایزه‌ای یافت نشد</p>
        </div>

        <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <article
            v-for="tpl in filteredTemplates"
            :key="tpl.id"
            class="flex flex-col justify-between rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-xs space-y-4"
          >
            <div class="space-y-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <span class="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-bold text-[#C81E1E]">
                    {{ rewardTypeLabels[tpl.reward_type] }}
                  </span>
                  <h2 class="mt-2 text-base font-extrabold text-[#141414]">{{ tpl.title }}</h2>
                </div>
                <span
                  class="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                  :class="tpl.is_active ? 'bg-[#EDF7ED] text-[#1E5E22]' : 'bg-[#FEF2F2] text-[#C81E1E]'"
                >
                  {{ tpl.is_active ? 'فعال' : 'غیرفعال' }}
                </span>
              </div>

              <p class="text-sm font-bold text-[#15803D]">{{ formatTemplateBenefit(tpl) }}</p>

              <p v-if="tpl.description" class="text-xs leading-relaxed text-[#525252]">
                {{ tpl.description }}
              </p>

              <div class="grid grid-cols-2 gap-2 rounded-2xl bg-[#F3F1ED] p-3 text-[11px] text-[#525252]">
                <div>
                  حداقل سفارش:
                  <strong class="block text-[#141414]">{{ tpl.min_order_amount > 0 ? formatToman(tpl.min_order_amount) : 'بدون محدودیت' }}</strong>
                </div>
                <div>
                  اعتبار پیش‌فرض:
                  <strong class="block text-[#141414]">{{ toPersianDigits(tpl.default_duration_days) }} روز / {{ tpl.default_max_uses ? `${toPersianDigits(tpl.default_max_uses)} بار` : 'نامحدود' }}</strong>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[#F3F1ED] pt-3">
              <button
                type="button"
                :disabled="!tpl.is_active"
                @click="openAssignDialog(tpl)"
                class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#C81E1E] disabled:opacity-40"
              >
                <Send class="h-3.5 w-3.5" aria-hidden="true" />
                <span>اعطا به مشتریان</span>
              </button>

              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  @click="openEditTemplateDialog(tpl)"
                  aria-label="ویرایش قالب"
                  class="touch-target flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E5E5] bg-white text-[#141414] hover:border-[#C81E1E] hover:text-[#C81E1E]"
                >
                  <Edit3 class="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  @click="deleteTemplate(tpl)"
                  aria-label="حذف قالب"
                  class="touch-target flex h-9 w-9 items-center justify-center rounded-full border border-[#C81E1E]/25 bg-[#FEF2F2] text-[#C81E1E] hover:bg-[#C81E1E] hover:text-white"
                >
                  <Trash2 class="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>

    <dialog
      ref="templateDialogRef"
      closedby="any"
      aria-labelledby="tpl-dialog-title"
      class="modal-top-layer m-auto w-full max-w-xl rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <form class="p-6 sm:p-7 space-y-4 text-xs" @submit.prevent="saveTemplate">
        <h2 id="tpl-dialog-title" class="text-lg font-extrabold text-[#141414]">
          {{ editingTemplateId !== null ? 'ویرایش قالب جایزه' : 'ایجاد قالب جایزه جدید' }}
        </h2>

        <div class="grid gap-3 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label for="tpl-title" class="mb-1 block font-semibold">عنوان جایزه</label>
            <input
              id="tpl-title"
              v-model="templateForm.title"
              type="text"
              required
              placeholder="مثلاً پیتزا رایگان VIP یا ارسال رایگان"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div class="sm:col-span-2">
            <label for="tpl-desc" class="mb-1 block font-semibold">توضیحات نمایشی برای مشتری</label>
            <textarea
              id="tpl-desc"
              v-model="templateForm.description"
              v-autogrow
              rows="2"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label for="tpl-type" class="mb-1 block font-semibold">نوع جایزه</label>
            <AnimatedDropdown
              id="tpl-type"
              v-model="templateForm.reward_type"
              :options="rewardTypeOptions"
              label="نوع جایزه"
              variant="soft"
              block
              class="py-2.5"
            />
          </div>

          <div v-if="templateForm.reward_type === 'PRODUCT_DISCOUNT'">
            <label for="tpl-disc-type" class="mb-1 block font-semibold">نحوه محاسبه تخفیف محصول</label>
            <AnimatedDropdown
              id="tpl-disc-type"
              v-model="templateForm.discount_type"
              :options="discountTypeOptions"
              label="نحوه محاسبه تخفیف محصول"
              variant="soft"
              block
              class="py-2.5"
            />
          </div>

          <div v-if="showDiscountFields">
            <label for="tpl-disc-val" class="mb-1 block font-semibold">
              {{ templateForm.reward_type === 'PERCENTAGE_DISCOUNT' || (templateForm.reward_type === 'PRODUCT_DISCOUNT' && templateForm.discount_type === 'PERCENTAGE') ? 'درصد تخفیف' : 'مبلغ تخفیف (تومان)' }}
            </label>
            <input
              id="tpl-disc-val"
              v-model.number="templateForm.discount_value"
              type="number"
              min="1"
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div v-if="templateForm.reward_type === 'PERCENTAGE_DISCOUNT' || (templateForm.reward_type === 'PRODUCT_DISCOUNT' && templateForm.discount_type === 'PERCENTAGE')">
            <label for="tpl-max-disc" class="mb-1 block font-semibold">سقف تخفیف (تومان - اختیاری)</label>
            <input
              id="tpl-max-disc"
              v-model.number="templateForm.max_discount_amount"
              type="number"
              min="0"
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div v-if="showTargetProductField">
            <label for="tpl-target-product" class="mb-1 block font-semibold">محصول هدف</label>
            <AnimatedDropdown
              id="tpl-target-product"
              v-model.number="templateForm.target_product"
              :options="targetProductOptions"
              label="محصول هدف"
              placeholder="انتخاب محصول"
              variant="soft"
              block
              class="py-2.5"
            />
          </div>

          <div v-if="templateForm.reward_type === 'FREE_PRODUCT'">
            <label for="tpl-free-qty" class="mb-1 block font-semibold">تعداد محصول هدیه</label>
            <input
              id="tpl-free-qty"
              v-model.number="templateForm.free_quantity"
              type="number"
              min="1"
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label for="tpl-min-order" class="mb-1 block font-semibold">حداقل مبلغ سبد (تومان)</label>
            <input
              id="tpl-min-order"
              v-model.number="templateForm.min_order_amount"
              type="number"
              min="0"
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label for="tpl-days" class="mb-1 block font-semibold">مدت اعتبار پیش‌فرض (روز)</label>
            <input
              id="tpl-days"
              v-model.number="templateForm.default_duration_days"
              type="number"
              min="1"
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label for="tpl-max-uses" class="mb-1 block font-semibold">حداکثر استفاده پیش‌فرض (خالی=نامحدود)</label>
            <input
              id="tpl-max-uses"
              v-model.number="templateForm.default_max_uses"
              type="number"
              min="1"
              dir="ltr"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <label class="flex items-center gap-2 font-semibold">
          <input v-model="templateForm.is_active" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
          <span>این قالب جایزه فعال است</span>
        </label>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            @click="closeTemplateDialog"
            class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2 font-bold text-[#525252]"
          >
            انصراف
          </button>
          <button
            type="submit"
            :disabled="savingTemplate"
            class="touch-target rounded-full bg-[#C81E1E] px-6 py-2 font-bold text-white"
          >
            {{ savingTemplate ? 'در حال ذخیره...' : 'ذخیره قالب' }}
          </button>
        </div>
      </form>
    </dialog>

    <dialog
      ref="assignDialogRef"
      closedby="any"
      aria-labelledby="assign-dialog-title"
      class="modal-top-layer m-auto w-full max-w-2xl rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <form class="p-6 sm:p-7 space-y-4 text-xs" @submit.prevent="submitAssign">
        <div class="flex items-center justify-between">
          <h2 id="assign-dialog-title" class="text-lg font-extrabold text-[#141414]">
            اعطای گروهی جایزه
          </h2>
          <Users class="h-5 w-5 text-[#C81E1E]" aria-hidden="true" />
        </div>

        <div>
          <label for="assign-tpl" class="mb-1 block font-semibold">انتخاب قالب جایزه</label>
          <AnimatedDropdown
            id="assign-tpl"
            v-model.number="assignForm.template_id"
            :options="assignableTemplateOptions"
            label="انتخاب قالب جایزه"
            placeholder="انتخاب قالب"
            variant="soft"
            block
            class="py-2.5"
          />
        </div>

        <div class="flex gap-2 rounded-xl bg-[#F3F1ED] p-1">
          <button
            type="button"
            @click="assignMode = 'filters'"
            class="flex-1 rounded-lg py-2 font-bold transition-colors"
            :class="assignMode === 'filters' ? 'bg-[#C81E1E] text-white' : 'text-[#525252]'"
          >
            بر اساس فیلترهای سگمنت CRM
          </button>
          <button
            type="button"
            @click="assignMode = 'customers'"
            class="flex-1 rounded-lg py-2 font-bold transition-colors"
            :class="assignMode === 'customers' ? 'bg-[#C81E1E] text-white' : 'text-[#525252]'"
          >
            انتخاب دستی مشتریان ({{ toPersianDigits(selectedCustomerIds.length) }})
          </button>
        </div>

        <div v-if="assignMode === 'filters'" class="grid gap-3 sm:grid-cols-3 rounded-2xl border border-[#E5E5E5] p-4">
          <div>
            <label for="af-sub" class="mb-1 block font-semibold">وضعیت VIP</label>
            <AnimatedDropdown
              id="af-sub"
              v-model="assignForm.has_subscription"
              :options="assignSubscriptionOptions"
              label="وضعیت VIP"
              size="sm"
              variant="soft"
              block
              class="py-2"
            />
          </div>
          <div>
            <label for="af-min-ord" class="mb-1 block font-semibold">حداقل سفارش</label>
            <input id="af-min-ord" v-model="assignForm.min_orders" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
          </div>
          <div>
            <label for="af-max-ord" class="mb-1 block font-semibold">حداکثر سفارش</label>
            <input id="af-max-ord" v-model="assignForm.max_orders" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
          </div>
          <div>
            <label for="af-min-spent" class="mb-1 block font-semibold">حداقل کل خرید (تومان)</label>
            <input id="af-min-spent" v-model="assignForm.min_total_spent" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
          </div>
          <div>
            <label for="af-min-aov" class="mb-1 block font-semibold">حداقل میانگین سبد</label>
            <input id="af-min-aov" v-model="assignForm.min_aov" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
          </div>
          <div>
            <label for="af-min-monthly" class="mb-1 block font-semibold">حداقل سفارش ماهانه</label>
            <input id="af-min-monthly" v-model="assignForm.min_avg_orders_per_month" type="number" step="0.1" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
          </div>
          <div>
            <label for="af-prod" class="mb-1 block font-semibold">خریدار محصول</label>
            <AnimatedDropdown
              id="af-prod"
              v-model="assignForm.product_id"
              :options="assignProductOptions"
              label="خریدار محصول"
              size="sm"
              variant="soft"
              block
              class="py-2"
            />
          </div>
          <div>
            <label for="af-prod-cnt" class="mb-1 block font-semibold">حداقل دفعات خرید محصول</label>
            <input id="af-prod-cnt" v-model="assignForm.min_product_purchases" type="number" min="1" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
          </div>
          <div>
            <label for="af-inactive" class="mb-1 block font-semibold">عدم خرید طی (روز اخیر)</label>
            <input id="af-inactive" v-model="assignForm.inactive_days" type="number" min="1" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-2" />
          </div>
        </div>

        <div v-else class="max-h-52 overflow-y-auto overscroll-contain rounded-2xl border border-[#E5E5E5] p-3 space-y-1.5">
          <label
            v-for="cust in customers"
            :key="cust.id"
            class="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[#F3F1ED]"
          >
            <span class="flex items-center gap-2">
              <input v-model="selectedCustomerIds" type="checkbox" :value="cust.id" class="h-4 w-4 accent-[#C81E1E]" />
              <span class="font-bold">{{ cust.full_name || 'بدون نام' }}</span>
              <span dir="ltr" class="text-[#525252]">{{ toPersianDigits(cust.phone) }}</span>
            </span>
            <span v-if="cust.subscription_code" dir="ltr" class="rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
              {{ cust.subscription_code }}
            </span>
          </label>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="af-days" class="mb-1 block font-semibold">مدت اعتبار (روز)</label>
            <input id="af-days" v-model.number="assignForm.duration_days" type="number" min="1" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-sm" />
          </div>
          <div>
            <label for="af-uses" class="mb-1 block font-semibold">سقف استفاده (خالی=پیش‌فرض قالب)</label>
            <input id="af-uses" v-model.number="assignForm.max_uses" type="number" min="1" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2 text-sm" />
          </div>
        </div>

        <label class="flex items-center gap-2 font-semibold">
          <input v-model="assignForm.send_sms" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
          <span>ارسال پیامک اطلاع‌رسانی پس از اعطای جایزه</span>
        </label>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            @click="closeAssignDialog"
            class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2 font-bold text-[#525252]"
          >
            انصراف
          </button>
          <button
            type="submit"
            :disabled="assigning"
            class="touch-target rounded-full bg-[#C81E1E] px-6 py-2 font-bold text-white"
          >
            {{ assigning ? 'در حال اعطا...' : 'تایید و اعطای جایزه' }}
          </button>
        </div>
      </form>
    </dialog>
  </div>
</template>
