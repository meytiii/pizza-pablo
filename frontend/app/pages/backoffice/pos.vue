<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { Banknote, Minus, Plus, Printer, Search, Trash2, Wallet } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeReload } from '~/composables/useBackofficeReload'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import GooeyLoader from '~/components/ui/GooeyLoader.vue'
import OrderReceiptPrint from '~/components/backoffice/OrderReceiptPrint.vue'
import { backofficeApi, storefrontApi } from '~/services/api'
import {
  DELIVERY_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
} from '~/utils/orderLabels'
import type {
  ActiveCashShift,
  DeliveryType,
  MenuCategoryPublic,
  MenuProductPublic,
  OrderDetailBackoffice,
  OrderReceipt,
  PaymentMethod,
  PosOrderCreatePayload,
  ProductDetailPublic,
  RestaurantSettings,
} from '~/types'

definePageMeta({
  backoffice: {
    title: 'صندوق فروش',
    subtitle: 'ثبت سفارش حضوری، تلفنی و سالن با پرداخت نقدی یا کارت‌خوان',
  },
})

useBackofficeReload(loadPage)

const { formatToman, formatSignedToman, toPersianDigits } = usePersian()

interface TicketLine {
  product: ProductDetailPublic
  quantity: number
  addons: Record<number, number>
}

const categories = ref<MenuCategoryPublic[]>([])
const settings = ref<RestaurantSettings | null>(null)
const loadingCatalog = ref(true)
const catalogError = ref('')
const addingProductId = ref<number | null>(null)
const search = ref('')
const activeCategoryId = ref<number | 'all'>('all')

const ticket = ref<TicketLine[]>([])
const deliveryType = ref<DeliveryType>('DINE_IN')
const paymentMethod = ref<PaymentMethod>('CASH')
const customerPhone = ref('')
const guestName = ref('')
const guestPhone = ref('')
const deliveryAddressText = ref('')
const isOutOfZone = ref(false)
const notes = ref('')
const promoCode = ref('')

const submitting = ref(false)
const createdOrder = ref<OrderDetailBackoffice | null>(null)
const printableReceipt = ref<OrderReceipt | null>(null)
const printing = ref(false)

const activeShift = ref<ActiveCashShift | null>(null)
const shiftLoading = ref(true)
const shiftBusy = ref(false)
const showCloseForm = ref(false)
const openingFloat = ref(0)
const cashCounted = ref(0)
const cardPosCounted = ref(0)
const closingNotes = ref('')

const shiftDiscrepancyPreview = computed(() => {
  if (!activeShift.value) return 0
  return Math.round(Number(cashCounted.value) || 0) - activeShift.value.running_expected_cash
})

const deliveryTypeOptions: Array<{ value: DeliveryType; label: string }> = [
  { value: 'DINE_IN', label: DELIVERY_TYPE_LABELS.DINE_IN },
  { value: 'PICKUP', label: DELIVERY_TYPE_LABELS.PICKUP },
  { value: 'DELIVERY', label: DELIVERY_TYPE_LABELS.DELIVERY },
]

const paymentMethodOptions: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'CASH', label: PAYMENT_METHOD_LABELS.CASH },
  { value: 'CARD_POS', label: PAYMENT_METHOD_LABELS.CARD_POS },
]

const hasCustomerPhone = computed(() => customerPhone.value.trim().length > 0)

const visibleProducts = computed(() => {
  const scoped =
    activeCategoryId.value === 'all'
      ? categories.value
      : categories.value.filter(category => category.id === activeCategoryId.value)
  const q = search.value.trim().toLowerCase()
  return scoped
    .flatMap(category => category.products)
    .filter(product => !q || product.name.toLowerCase().includes(q))
})

const ticketQuantity = computed(() => ticket.value.reduce((sum, line) => sum + line.quantity, 0))

const subtotal = computed(() =>
  ticket.value.reduce((sum, line) => sum + lineTotal(line), 0)
)

const packagingFee = computed(() => {
  if (!settings.value || deliveryType.value === 'DINE_IN') return 0
  return settings.value.packaging_fee
})

const deliveryFee = computed(() => {
  if (!settings.value || deliveryType.value !== 'DELIVERY') return 0
  return isOutOfZone.value
    ? settings.value.out_zone_delivery_fee
    : settings.value.in_zone_delivery_fee
})

const estimatedTotal = computed(() => subtotal.value + packagingFee.value + deliveryFee.value)

function lineAddonsTotal(line: TicketLine): number {
  return line.product.addons.reduce(
    (sum, addon) => sum + (line.addons[addon.addon_id] ?? 0) * addon.price,
    0
  )
}

function lineTotal(line: TicketLine): number {
  return line.product.price * line.quantity + lineAddonsTotal(line)
}

async function loadCatalog() {
  loadingCatalog.value = true
  catalogError.value = ''
  try {
    const [menu, restaurantSettings] = await Promise.all([
      storefrontApi.catalog.getMenu(),
      backofficeApi.cms.getRestaurantSettings(),
    ])
    categories.value = menu.categories
    settings.value = restaurantSettings
  } catch (err) {
    catalogError.value = err instanceof Error ? err.message : 'خطا در دریافت منو'
  } finally {
    loadingCatalog.value = false
  }
}

async function addProduct(product: MenuProductPublic) {
  if (product.status !== 'AVAILABLE') {
    toast.error('این محصول در حال حاضر موجود نیست')
    return
  }
  const existing = ticket.value.find(line => line.product.id === product.id)
  if (existing) {
    existing.quantity += 1
    return
  }
  addingProductId.value = product.id
  try {
    const detail = await storefrontApi.catalog.getProductBySlug(product.slug)
    ticket.value.push({ product: detail, quantity: 1, addons: {} })
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'افزودن محصول ناموفق بود')
  } finally {
    addingProductId.value = null
  }
}

function changeQuantity(line: TicketLine, delta: number) {
  const next = line.quantity + delta
  if (next <= 0) {
    removeLine(line)
    return
  }
  line.quantity = Math.min(next, 99)
}

function changeAddonQuantity(line: TicketLine, addonId: number, delta: number, maxQuantity: number) {
  const current = line.addons[addonId] ?? 0
  const next = Math.min(Math.max(current + delta, 0), maxQuantity)
  line.addons[addonId] = next
}

function removeLine(line: TicketLine) {
  ticket.value = ticket.value.filter(entry => entry !== line)
}

function resetTicket() {
  ticket.value = []
  guestName.value = ''
  guestPhone.value = ''
  customerPhone.value = ''
  deliveryAddressText.value = ''
  isOutOfZone.value = false
  notes.value = ''
  promoCode.value = ''
}

async function submitOrder() {
  if (ticket.value.length === 0) {
    toast.error('سبد سفارش خالی است')
    return
  }
  if (deliveryType.value === 'DELIVERY' && !deliveryAddressText.value.trim()) {
    toast.error('برای سفارش ارسالی، آدرس یا متن آدرس الزامی است')
    return
  }

  const payload: PosOrderCreatePayload = {
    delivery_type: deliveryType.value,
    payment_method: paymentMethod.value,
    customer_phone: hasCustomerPhone.value ? customerPhone.value.trim() : null,
    guest_name: guestName.value.trim(),
    guest_phone: hasCustomerPhone.value ? '' : guestPhone.value.trim(),
    delivery_address_text:
      deliveryType.value === 'DELIVERY' ? deliveryAddressText.value.trim() : '',
    is_out_of_zone: deliveryType.value === 'DELIVERY' && isOutOfZone.value,
    notes_to_kitchen: notes.value.trim(),
    promo_code: promoCode.value.trim() || null,
    items: ticket.value.map(line => ({
      product_id: line.product.id,
      quantity: line.quantity,
      addons: line.product.addons
        .filter(addon => (line.addons[addon.addon_id] ?? 0) > 0)
        .map(addon => ({
          addon_id: addon.addon_id,
          quantity: line.addons[addon.addon_id] ?? 0,
        })),
    })),
  }

  submitting.value = true
  try {
    const order = await backofficeApi.orders.createPosOrder(payload)
    createdOrder.value = order
    printableReceipt.value = null
    resetTicket()
    toast.success(
      `سفارش #${toPersianDigits(order.daily_number ?? order.id)} ثبت و به آشپزخانه ارسال شد`
    )
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ثبت سفارش ناموفق بود')
  } finally {
    submitting.value = false
  }
}

async function printCreatedReceipt() {
  if (!createdOrder.value) return
  printing.value = true
  try {
    printableReceipt.value = await backofficeApi.orders.getReceipt(createdOrder.value.id)
    await nextTick()
    window.print()
  } catch (err) {
    printableReceipt.value = null
    toast.error(err instanceof Error ? err.message : 'دریافت رسید ناموفق بود')
  } finally {
    printing.value = false
  }
}

function startNewOrder() {
  createdOrder.value = null
  printableReceipt.value = null
}

async function loadShift() {
  shiftLoading.value = true
  try {
    const res = await backofficeApi.shifts.getCurrent()
    activeShift.value = res.active_shift
    if (!res.active_shift) {
      showCloseForm.value = false
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت وضعیت شیفت ناموفق بود')
  } finally {
    shiftLoading.value = false
  }
}

async function openShift() {
  const openingFloatValue = Math.round(Number(openingFloat.value) || 0)
  if (openingFloatValue < 0) {
    toast.error('تنخواه اولیه نمی‌تواند منفی باشد')
    return
  }
  shiftBusy.value = true
  try {
    await backofficeApi.shifts.open({ opening_float: openingFloatValue })
    toast.success('شیفت صندوق باز شد')
    openingFloat.value = 0
    await loadShift()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'باز کردن شیفت ناموفق بود')
  } finally {
    shiftBusy.value = false
  }
}

function startClosingShift() {
  cashCounted.value = activeShift.value?.running_expected_cash ?? 0
  cardPosCounted.value = activeShift.value?.running_card_pos_sales ?? 0
  closingNotes.value = ''
  showCloseForm.value = true
}

async function closeShift() {
  const cash = Math.round(Number(cashCounted.value) || 0)
  const cardPos = Math.round(Number(cardPosCounted.value) || 0)
  if (cash < 0 || cardPos < 0) {
    toast.error('مبلغ شمارش‌شده نمی‌تواند منفی باشد')
    return
  }
  shiftBusy.value = true
  try {
    const closed = await backofficeApi.shifts.close({
      actual_cash_counted: cash,
      actual_card_pos_counted: cardPos,
      closing_notes: closingNotes.value.trim(),
    })
    toast.success(
      `شیفت بسته شد — اختلاف نقد ${formatSignedToman(closed.cash_discrepancy ?? 0)}`
    )
    showCloseForm.value = false
    await loadShift()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'بستن شیفت ناموفق بود')
  } finally {
    shiftBusy.value = false
  }
}

async function loadPage() {
  await Promise.all([loadCatalog(), loadShift()])
}

onMounted(() => {
  void loadPage()
})

useHead({
  title: 'صندوق فروش | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div class="space-y-5">
    <section class="rounded-3xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-white)] p-4 shadow-sm sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="flex items-center gap-3">
          <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--color-brand-red)]/10 text-[var(--color-brand-red)]">
            <Wallet class="h-5 w-5" />
          </div>
          <div>
            <h2 class="text-base font-extrabold text-[var(--color-text-primary)]">شیفت صندوق</h2>
            <p class="text-xs text-[var(--color-text-secondary)]">
              {{
                shiftLoading
                  ? 'در حال بررسی وضعیت شیفت...'
                  : activeShift
                    ? `باز شده توسط ${activeShift.opened_by_name || activeShift.opened_by_phone}`
                    : 'شیفتی باز نیست؛ برای ثبت فروش نقدی شیفت را باز کنید.'
              }}
            </p>
          </div>
        </div>

        <div v-if="!shiftLoading" class="flex flex-wrap items-center gap-2">
          <template v-if="!activeShift">
            <input
              v-model.number="openingFloat"
              type="number"
              min="0"
              step="10000"
              dir="ltr"
              aria-label="تنخواه اولیه صندوق"
              placeholder="تنخواه اولیه"
              class="w-40 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-2 text-sm"
            />
            <button
              type="button"
              :disabled="shiftBusy"
              class="touch-target inline-flex items-center gap-2 rounded-full bg-[var(--color-brand-red)] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[var(--color-brand-red-deep)] disabled:opacity-60"
              @click="openShift"
            >
              <Banknote class="h-4 w-4" />
              <span>{{ shiftBusy ? 'در حال باز کردن...' : 'باز کردن شیفت' }}</span>
            </button>
          </template>

          <button
            v-else-if="!showCloseForm"
            type="button"
            class="touch-target inline-flex items-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-white px-5 py-2 text-xs font-bold text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-brand-red)] hover:text-[var(--color-brand-red)]"
            @click="startClosingShift"
          >
            <span>بستن و تسویه شیفت</span>
          </button>
        </div>
      </div>

      <div v-if="activeShift" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div class="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] p-3">
          <p class="text-[11px] text-[var(--color-text-secondary)]">تنخواه اولیه</p>
          <p class="mt-1 text-sm font-bold text-[var(--color-text-primary)]">
            {{ formatToman(activeShift.opening_float) }}
          </p>
        </div>
        <div class="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] p-3">
          <p class="text-[11px] text-[var(--color-text-secondary)]">فروش نقدی</p>
          <p class="mt-1 text-sm font-bold text-[var(--color-text-primary)]">
            {{ formatToman(activeShift.running_cash_sales) }}
          </p>
        </div>
        <div class="rounded-2xl border border-[var(--color-brand-red)]/30 bg-[var(--color-brand-red-soft)] p-3">
          <p class="text-[11px] text-[var(--color-text-secondary)]">نقد مورد انتظار</p>
          <p class="mt-1 text-sm font-bold text-[var(--color-brand-red)]">
            {{ formatToman(activeShift.running_expected_cash) }}
          </p>
        </div>
        <div class="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] p-3">
          <p class="text-[11px] text-[var(--color-text-secondary)]">فروش کارت‌خوان</p>
          <p class="mt-1 text-sm font-bold text-[var(--color-text-primary)]">
            {{ formatToman(activeShift.running_card_pos_sales) }}
          </p>
        </div>
        <div class="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] p-3">
          <p class="text-[11px] text-[var(--color-text-secondary)]">سفارش پرداخت‌شده</p>
          <p class="mt-1 text-sm font-bold text-[var(--color-text-primary)]">
            {{ toPersianDigits(activeShift.paid_orders_count) }}
          </p>
        </div>
      </div>

      <form
        v-if="activeShift && showCloseForm"
        class="mt-4 grid gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] p-4 sm:grid-cols-2 lg:grid-cols-4"
        @submit.prevent="closeShift"
      >
        <div>
          <label for="shift-cash" class="mb-1 block text-[11px] font-bold text-[var(--color-text-secondary)]">
            نقد شمارش‌شده (تومان)
          </label>
          <input
            id="shift-cash"
            v-model.number="cashCounted"
            type="number"
            min="0"
            step="1"
            dir="ltr"
            class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label for="shift-card" class="mb-1 block text-[11px] font-bold text-[var(--color-text-secondary)]">
            کارت‌خوان شمارش‌شده (تومان)
          </label>
          <input
            id="shift-card"
            v-model.number="cardPosCounted"
            type="number"
            min="0"
            step="1"
            dir="ltr"
            class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
          />
        </div>
        <div class="sm:col-span-2 lg:col-span-1">
          <label for="shift-notes" class="mb-1 block text-[11px] font-bold text-[var(--color-text-secondary)]">
            یادداشت تسویه
          </label>
          <input
            id="shift-notes"
            v-model="closingNotes"
            type="text"
            class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
          />
        </div>
        <div class="flex items-end gap-2">
          <p
            class="flex-1 text-[11px] font-bold"
            :class="shiftDiscrepancyPreview < 0 ? 'text-[var(--color-brand-red)]' : 'text-[#1E5E22]'"
          >
            اختلاف نقد: {{ formatSignedToman(shiftDiscrepancyPreview) }}
          </p>
          <button
            type="button"
            class="touch-target rounded-full border border-[var(--color-border-subtle)] bg-white px-4 py-2 text-xs font-bold text-[var(--color-text-secondary)]"
            @click="showCloseForm = false"
          >
            انصراف
          </button>
          <button
            type="submit"
            :disabled="shiftBusy"
            class="touch-target rounded-full bg-[var(--color-brand-red)] px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            {{ shiftBusy ? 'در حال بستن...' : 'ثبت تسویه' }}
          </button>
        </div>
      </form>
    </section>

    <div class="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <section class="space-y-4 rounded-3xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-white)] p-4 shadow-sm sm:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-extrabold text-[var(--color-text-primary)]">منوی فروش</h2>
        <div class="relative w-full max-w-xs">
          <label for="pos-search" class="visually-hidden">جستجوی محصول</label>
          <input
            id="pos-search"
            v-model="search"
            type="search"
            placeholder="جستجوی غذا..."
            class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] py-2.5 ps-3 pe-9 text-sm"
          />
          <Search class="pointer-events-none absolute top-3 end-3 h-4 w-4 text-[var(--color-text-secondary)]" />
        </div>
      </div>

      <div v-if="loadingCatalog" class="flex min-h-[16rem] items-center justify-center" aria-busy="true">
        <GooeyLoader size="md" />
      </div>

      <div
        v-else-if="catalogError"
        role="alert"
        class="rounded-2xl border border-[var(--color-brand-red)]/25 bg-[var(--color-brand-red-soft)] p-4 text-sm font-medium text-[var(--color-brand-red)]"
      >
        {{ catalogError }}
      </div>

      <template v-else>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="touch-target rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors"
            :class="
              activeCategoryId === 'all'
                ? 'bg-[var(--color-brand-red)] text-white'
                : 'border border-[var(--color-border-subtle)] bg-white text-[var(--color-text-primary)] hover:bg-[var(--color-surface-warm)]'
            "
            @click="activeCategoryId = 'all'"
          >
            همه
          </button>
          <button
            v-for="category in categories"
            :key="category.id"
            type="button"
            class="touch-target rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors"
            :class="
              activeCategoryId === category.id
                ? 'bg-[var(--color-brand-red)] text-white'
                : 'border border-[var(--color-border-subtle)] bg-white text-[var(--color-text-primary)] hover:bg-[var(--color-surface-warm)]'
            "
            @click="activeCategoryId = category.id"
          >
            {{ category.name }}
          </button>
        </div>

        <p v-if="visibleProducts.length === 0" class="py-10 text-center text-sm text-[var(--color-text-secondary)]">
          غذایی با این جستجو پیدا نشد.
        </p>

        <div v-else class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            v-for="product in visibleProducts"
            :key="product.id"
            type="button"
            :disabled="product.status !== 'AVAILABLE' || addingProductId === product.id"
            class="touch-target flex flex-col items-start gap-1.5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-warm)] p-3.5 text-start transition-colors hover:border-[var(--color-brand-red)]/40 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
            @click="addProduct(product)"
          >
            <span class="text-sm font-bold text-[var(--color-text-primary)]">{{ product.name }}</span>
            <span class="text-xs font-semibold text-[var(--color-text-secondary)]">
              {{ formatToman(product.price) }}
            </span>
            <span
              v-if="product.status !== 'AVAILABLE'"
              class="rounded-full bg-[var(--color-brand-red-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-brand-red)]"
            >
              ناموجود
            </span>
          </button>
        </div>
      </template>
    </section>

    <section class="space-y-4">
      <div
        v-if="createdOrder"
        role="status"
        class="space-y-4 rounded-3xl border border-[var(--color-brand-red)]/25 bg-[var(--color-surface-white)] p-5 shadow-sm sm:p-6"
      >
        <div class="flex items-center justify-between gap-3">
          <div>
            <p class="text-xs font-semibold text-[var(--color-text-secondary)]">سفارش ثبت شد</p>
            <p class="text-2xl font-extrabold text-[var(--color-brand-red)]">
              #{{ toPersianDigits(createdOrder.daily_number ?? createdOrder.id) }}
            </p>
          </div>
          <span class="rounded-full bg-[var(--color-success)]/10 px-3 py-1 text-xs font-bold text-[var(--color-success)]">
            پرداخت‌شده
          </span>
        </div>

        <dl class="grid gap-2 text-sm">
          <div class="flex items-center justify-between">
            <dt class="text-[var(--color-text-secondary)]">نوع تحویل</dt>
            <dd class="font-bold">{{ DELIVERY_TYPE_LABELS[createdOrder.delivery_type] }}</dd>
          </div>
          <div class="flex items-center justify-between">
            <dt class="text-[var(--color-text-secondary)]">روش پرداخت</dt>
            <dd class="font-bold">{{ PAYMENT_METHOD_LABELS[createdOrder.payment_method] }}</dd>
          </div>
          <div class="flex items-center justify-between">
            <dt class="text-[var(--color-text-secondary)]">مشتری</dt>
            <dd class="font-bold">{{ createdOrder.customer_name || 'مهمان' }}</dd>
          </div>
          <div class="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2 text-base">
            <dt class="font-bold">مبلغ دریافت‌شده</dt>
            <dd class="font-extrabold text-[var(--color-brand-red)]">
              {{ formatToman(createdOrder.total_amount) }}
            </dd>
          </div>
        </dl>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            :disabled="printing"
            class="touch-target inline-flex items-center gap-2 rounded-full bg-[var(--color-brand-red)] px-5 py-2.5 text-sm font-bold text-white hover:bg-[var(--color-brand-red-deep)] disabled:opacity-60"
            @click="printCreatedReceipt"
          >
            <Printer class="h-4 w-4" />
            <span>{{ printing ? 'در حال آماده‌سازی...' : 'چاپ رسید' }}</span>
          </button>
          <NuxtLink
            to="/backoffice/orders"
            class="touch-target rounded-full border border-[var(--color-border-subtle)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-warm)]"
          >
            مشاهده سفارش‌ها
          </NuxtLink>
          <button
            type="button"
            class="touch-target rounded-full px-4 py-2.5 text-sm font-semibold text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-warm)]"
            @click="startNewOrder"
          >
            سفارش جدید
          </button>
        </div>
      </div>

      <div class="rounded-3xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-white)] p-4 shadow-sm sm:p-6">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-extrabold text-[var(--color-text-primary)]">
            سبد سفارش
            <span v-if="ticketQuantity > 0" class="text-sm font-semibold text-[var(--color-text-secondary)]">
              ({{ toPersianDigits(ticketQuantity) }} مورد)
            </span>
          </h2>
          <button
            v-if="ticket.length > 0"
            type="button"
            class="touch-target rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-red)] hover:bg-[var(--color-brand-red-soft)]"
            @click="ticket = []"
          >
            خالی کردن
          </button>
        </div>

        <p v-if="ticket.length === 0" class="py-8 text-center text-sm text-[var(--color-text-secondary)]">
          برای شروع، از منو غذا انتخاب کنید.
        </p>

        <ul v-else class="mt-4 divide-y divide-[var(--color-border-subtle)]">
          <li v-for="line in ticket" :key="line.product.id" class="py-3">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <p class="text-sm font-bold text-[var(--color-text-primary)]">{{ line.product.name }}</p>
                <p class="text-xs text-[var(--color-text-secondary)]">{{ formatToman(line.product.price) }}</p>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="touch-target inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-white"
                  :aria-label="`کاهش ${line.product.name}`"
                  @click="changeQuantity(line, -1)"
                >
                  <Minus class="h-3.5 w-3.5" />
                </button>
                <span class="w-6 text-center text-sm font-extrabold">{{ toPersianDigits(line.quantity) }}</span>
                <button
                  type="button"
                  class="touch-target inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-white"
                  :aria-label="`افزایش ${line.product.name}`"
                  @click="changeQuantity(line, 1)"
                >
                  <Plus class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  class="touch-target inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--color-brand-red)] hover:bg-[var(--color-brand-red-soft)]"
                  :aria-label="`حذف ${line.product.name}`"
                  @click="removeLine(line)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div v-if="line.product.addons.length > 0" class="mt-2 space-y-1.5 rounded-xl bg-[var(--color-surface-soft)] p-2.5">
              <p class="text-[11px] font-bold text-[var(--color-text-secondary)]">افزودنی‌ها</p>
              <div
                v-for="addon in line.product.addons"
                :key="addon.addon_id"
                class="flex items-center justify-between gap-2 text-xs"
              >
                <span class="min-w-0">
                  {{ addon.name }}
                  <span class="text-[var(--color-text-muted)]">(+{{ formatToman(addon.price) }})</span>
                </span>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class="touch-target inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-white"
                    :aria-label="`کاهش ${addon.name}`"
                    @click="changeAddonQuantity(line, addon.addon_id, -1, addon.max_quantity)"
                  >
                    <Minus class="h-3 w-3" />
                  </button>
                  <span class="w-5 text-center font-bold">{{ toPersianDigits(line.addons[addon.addon_id] ?? 0) }}</span>
                  <button
                    type="button"
                    class="touch-target inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-white"
                    :aria-label="`افزایش ${addon.name}`"
                    @click="changeAddonQuantity(line, addon.addon_id, 1, addon.max_quantity)"
                  >
                    <Plus class="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            <p class="mt-2 text-sm font-extrabold text-[var(--color-brand-red)]">
              {{ formatToman(lineTotal(line)) }}
            </p>
          </li>
        </ul>

        <div class="mt-4 space-y-2 border-t border-[var(--color-border-subtle)] pt-3 text-xs text-[var(--color-text-secondary)]">
          <div class="flex items-center justify-between">
            <span>جمع غذاها</span>
            <span class="font-bold text-[var(--color-text-primary)]">{{ formatToman(subtotal) }}</span>
          </div>
          <div v-if="packagingFee > 0" class="flex items-center justify-between">
            <span>بسته‌بندی</span>
            <span class="font-bold text-[var(--color-text-primary)]">{{ formatToman(packagingFee) }}</span>
          </div>
          <div v-if="deliveryFee > 0" class="flex items-center justify-between">
            <span>هزینه ارسال</span>
            <span class="font-bold text-[var(--color-text-primary)]">{{ formatToman(deliveryFee) }}</span>
          </div>
          <div class="flex items-center justify-between pt-1 text-base">
            <span class="font-bold">مبلغ قابل دریافت</span>
            <span class="font-extrabold text-[var(--color-brand-red)]">{{ formatToman(estimatedTotal) }}</span>
          </div>
          <p class="text-[11px] text-[var(--color-text-muted)]">
            تخفیف کد یا جایزه پس از ثبت روی مبلغ نهایی اعمال می‌شود.
          </p>
        </div>
      </div>

      <form
        class="space-y-4 rounded-3xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-white)] p-4 shadow-sm sm:p-6"
        @submit.prevent="submitOrder"
      >
        <h2 class="text-lg font-extrabold text-[var(--color-text-primary)]">اطلاعات سفارش</h2>

        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="pos-delivery" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              نوع تحویل
            </label>
            <AnimatedDropdown
              id="pos-delivery"
              v-model="deliveryType"
              :options="deliveryTypeOptions"
              label="نوع تحویل"
              variant="soft"
              block
              class="py-2.5"
            />
          </div>
          <div>
            <label for="pos-payment" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              روش پرداخت
            </label>
            <AnimatedDropdown
              id="pos-payment"
              v-model="paymentMethod"
              :options="paymentMethodOptions"
              label="روش پرداخت"
              variant="soft"
              block
              class="py-2.5"
            />
          </div>
        </div>

        <div>
          <label for="pos-customer-phone" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
            موبایل مشتری (اختیاری)
          </label>
          <input
            id="pos-customer-phone"
            v-model="customerPhone"
            type="tel"
            dir="ltr"
            inputmode="numeric"
            placeholder="09121234567"
            class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-2.5 text-sm"
          />
          <p class="mt-1 text-[11px] text-[var(--color-text-muted)]">
            {{
              hasCustomerPhone
                ? 'مشتری با همین شماره پیدا یا ساخته می‌شود و اعلان پرداخت برایش ارسال می‌شود.'
                : 'با ثبت شماره، کد تخفیف و جایزه باشگاه فعال می‌شود.'
            }}
          </p>
        </div>

        <div v-if="!hasCustomerPhone" class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="pos-guest-name" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              نام مهمان
            </label>
            <input
              id="pos-guest-name"
              v-model="guestName"
              type="text"
              maxlength="120"
              placeholder="مثلاً علی"
              class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label for="pos-guest-phone" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              موبایل مهمان
            </label>
            <input
              id="pos-guest-phone"
              v-model="guestPhone"
              type="tel"
              dir="ltr"
              inputmode="numeric"
              placeholder="09121234567"
              class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        <div v-if="deliveryType === 'DELIVERY'" class="space-y-3">
          <div>
            <label for="pos-address" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              آدرس تحویل
            </label>
            <textarea
              id="pos-address"
              v-model="deliveryAddressText"
              v-autogrow
              rows="2"
              placeholder="نشانی کامل مشتری همراه با پلاک و واحد"
              class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-2.5 text-sm"
            />
          </div>
          <label class="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
            <input v-model="isOutOfZone" type="checkbox" class="h-4 w-4 rounded border-[var(--color-border-subtle)]" />
            <span>آدرس خارج از محدوده ارسال است (هزینه ارسال برون‌محدوده)</span>
          </label>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="pos-notes" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              یادداشت برای آشپزخانه
            </label>
            <textarea
              id="pos-notes"
              v-model="notes"
              rows="2"
              placeholder="بدون سس، میز شماره ۳..."
              class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label for="pos-promo" class="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              کد تخفیف
            </label>
            <input
              id="pos-promo"
              v-model="promoCode"
              type="text"
              maxlength="50"
              dir="ltr"
              :disabled="!hasCustomerPhone"
              placeholder="PABLO10"
              class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-2.5 text-sm disabled:opacity-60"
            />
          </div>
        </div>

        <button
          type="submit"
          :disabled="submitting || ticket.length === 0"
          class="touch-target w-full rounded-full bg-[var(--color-brand-red)] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[var(--color-brand-red-deep)] disabled:opacity-60"
        >
          {{ submitting ? 'در حال ثبت...' : 'ثبت سفارش و دریافت پول' }}
        </button>
      </form>
    </section>

      <OrderReceiptPrint :receipt="printableReceipt" />
    </div>
  </div>
</template>
