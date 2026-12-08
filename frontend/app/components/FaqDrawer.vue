<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { X, Plus, ChevronLeft, ChevronRight, MessageCircleQuestion } from 'lucide-vue-next'
import { useUiStore } from '~/stores/ui'
import { useCmsStore } from '~/stores/cms'
import { usePersian } from '~/composables/usePersian'

interface FaqEntry {
  id: string
  question: string
  answer: string
}

interface FaqPage {
  id: string
  title: string
  entries: FaqEntry[]
}

const uiStore = useUiStore()
const cmsStore = useCmsStore()
const { toPersianDigits, formatTime } = usePersian()

const sheetRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
const pageIndex = ref(0)
const openEntryId = ref<string | null>(null)

let dragStartY = 0
let dragStartTime = 0
let dragOffset = 0
let dragging = false
let restoreFocusTo: HTMLElement | null = null

const workingHours = computed(() => {
  if (!cmsStore.restaurantStatus) return '۱۱:۰۰ تا ۰۱:۰۰'
  return `${formatTime(cmsStore.restaurantStatus.open_time)} تا ${formatTime(cmsStore.restaurantStatus.close_time)}`
})

const supportPhone = computed(() => cmsStore.footerSection?.phone || '۰۲۱-۲۲۰۰۵۵۸۸')

const pages = computed<FaqPage[]>(() => [
  {
    id: 'delivery',
    title: 'سفارش و تحویل',
    entries: [
      {
        id: 'delivery-time',
        question: 'سفارش من چقدر طول می‌کشه که برسه؟',
        answer:
          'هر پیتزا بعد از ثبت سفارش تازه پخته می‌شه؛ به همین دلیل زمان تقریبی آماده‌سازی در سبد خرید نمایش داده می‌شه. سفارش‌های درون محدوده معمولاً بین ۳۰ تا ۴۵ دقیقه و سفارش‌های خارج از محدوده تا ۶۰ دقیقه به دستتون می‌رسه.',
      },
      {
        id: 'delivery-fee',
        question: 'هزینه ارسال چطور حساب می‌شه؟',
        answer:
          'هزینه ارسال بر اساس محدوده آدرس تعیین می‌شه و بعد از انتخاب آدرس، دقیقاً در صفحه تسویه نمایش داده می‌شه. اگه سفارش رو حضوری در شعبه تحویل بگیرید، هزینه ارسال نداره.',
      },
      {
        id: 'delivery-tracking',
        question: 'می‌تونم سفارشمو پیگیری کنم؟',
        answer:
          'بله. بعد از ثبت سفارش، صفحه وضعیت سفارش مرحله‌به‌مرحله به‌روز می‌شه؛ از تایید و آماده‌سازی تا تحویل. اگه وارد حساب کاربری شده باشید، برای هر مرحله اعلان هم دریافت می‌کنید.',
      },
    ],
  },
  {
    id: 'payment',
    title: 'پرداخت و فاکتور',
    entries: [
      {
        id: 'payment-methods',
        question: 'چه روش‌های پرداختی دارید؟',
        answer:
          'پرداخت آنلاین با تمام کارت‌های عضو شتاب از طریق درگاه امن انجام می‌شه. برای سفارش‌های حضوری، پرداخت در محل هم امکان‌پذیره.',
      },
      {
        id: 'payment-discount',
        question: 'کد تخفیف رو کجا وارد کنم؟',
        answer:
          'در صفحه تسویه، بخش «کد تخفیف» رو باز کنید و کد رو وارد کنید. اگه کد معتبر باشه، مبلغ تخفیف بلافاصله از جمع فاکتور کم می‌شه.',
      },
      {
        id: 'payment-refund',
        question: 'اگه پرداخت انجام بشه ولی سفارش ثبت نشه چی می‌شه؟',
        answer:
          'این حالت خیلی کم پیش می‌آد، ولی اگه اتفاق بیفته مبلغ تراکنش به‌صورت خودکار بررسی و در صورت ناموفق بودن سفارش تا ۷۲ ساعت به حساب شما برمی‌گرده. شماره پیگیری رو نگه دارید تا پیگیری سریع‌تر انجام بشه.',
      },
    ],
  },
  {
    id: 'account',
    title: 'حساب کاربری و پشتیبانی',
    entries: [
      {
        id: 'account-signup',
        question: 'برای سفارش دادن باید ثبت‌نام کنم؟',
        answer:
          'فقط شماره موبایل کافیه. با یک کد پیامکی وارد می‌شید و سفارش‌ها، آدرس‌ها و علاقه‌مندی‌هاتون برای سفارش بعدی ذخیره می‌شه.',
      },
      {
        id: 'account-hours',
        question: 'ساعت کاری رستوران چنده؟',
        answer: `هر روز از ${workingHours.value} پذیرای شما هستیم. وضعیت باز یا بسته بودن رستوران همیشه بالای صفحه نمایش داده می‌شه و خارج از ساعت کاری امکان ثبت سفارش وجود نداره.`,
      },
      {
        id: 'account-support',
        question: 'چطور با پشتیبانی تماس بگیرم؟',
        answer: `برای پیگیری سفارش یا هر سوال دیگه، هر روز از ${workingHours.value} با شماره ${supportPhone.value} تماس بگیرید.`,
      },
    ],
  },
])

const currentPage = computed(() => pages.value[pageIndex.value])

const isFirstPage = computed(() => pageIndex.value === 0)
const isLastPage = computed(() => pageIndex.value === pages.value.length - 1)

const goToPage = (index: number) => {
  const next = Math.min(Math.max(index, 0), pages.value.length - 1)
  if (next === pageIndex.value) return
  pageIndex.value = next
  openEntryId.value = null
  scrollRef.value?.scrollTo({ top: 0 })
}

const toggleEntry = (id: string) => {
  openEntryId.value = openEntryId.value === id ? null : id
}

const resetSheetStyles = () => {
  const sheet = sheetRef.value
  if (!sheet) return
  sheet.style.transform = ''
  sheet.style.transition = ''
}

const handleDragStart = (event: PointerEvent) => {
  const sheet = sheetRef.value
  if (!sheet) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  dragging = true
  dragOffset = 0
  dragStartY = event.clientY
  dragStartTime = performance.now()
  sheet.style.transition = 'none'
  sheet.setPointerCapture(event.pointerId)
}

const handleDragMove = (event: PointerEvent) => {
  const sheet = sheetRef.value
  if (!sheet || !dragging) return
  dragOffset = Math.max(0, event.clientY - dragStartY)
  sheet.style.transform = `translateY(${dragOffset}px)`
}

const handleDragEnd = (event: PointerEvent) => {
  const sheet = sheetRef.value
  if (!sheet || !dragging) return
  dragging = false
  if (sheet.hasPointerCapture(event.pointerId)) {
    sheet.releasePointerCapture(event.pointerId)
  }

  const elapsed = Math.max(1, performance.now() - dragStartTime)
  const velocity = dragOffset / elapsed
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const closeDuration = reduced ? 0 : 230
  const settleDuration = reduced ? 0 : 260

  if (dragOffset > 120 || velocity > 0.55) {
    sheet.style.transition = `transform ${closeDuration}ms var(--ease-in)`
    sheet.style.transform = 'translateY(100%)'
    window.setTimeout(() => uiStore.closeFaq(), closeDuration)
    return
  }

  sheet.style.transition = `transform ${settleDuration}ms var(--ease-out)`
  sheet.style.transform = ''
  window.setTimeout(() => {
    if (sheetRef.value) sheetRef.value.style.transition = ''
  }, settleDuration)
}

const closeDrawer = () => {
  uiStore.closeFaq()
}

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && uiStore.isFaqOpen) {
    event.preventDefault()
    closeDrawer()
  }
}

watch(
  () => uiStore.isFaqOpen,
  async (isOpen) => {
    if (isOpen) {
      restoreFocusTo = document.activeElement as HTMLElement | null
      pageIndex.value = 0
      openEntryId.value = null
      await nextTick()
      sheetRef.value?.focus({ preventScroll: true })
      return
    }
    restoreFocusTo?.focus({ preventScroll: true })
    restoreFocusTo = null
  }
)

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Transition name="t-scrim">
    <div
      v-if="uiStore.isFaqOpen"
      class="fixed inset-0 z-[60] bg-[rgba(20,20,20,0.45)]"
      aria-hidden="true"
      @click="closeDrawer"
    />
  </Transition>

  <Transition name="t-sheet" @before-enter="resetSheetStyles" @after-leave="resetSheetStyles">
    <section
      v-if="uiStore.isFaqOpen"
      ref="sheetRef"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="faq-drawer-title"
      class="fixed inset-x-0 bottom-0 z-[60] mx-auto flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[26px] border border-b-0 border-[var(--color-border-subtle)] bg-white shadow-[var(--shadow-lg)] outline-none"
      @pointermove="handleDragMove"
      @pointerup="handleDragEnd"
      @pointercancel="handleDragEnd"
    >
      <div
        class="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-1 active:cursor-grabbing"
        aria-hidden="true"
        @pointerdown="handleDragStart"
      >
        <span class="h-1.5 w-11 rounded-full bg-[var(--color-border-subtle)]" />
      </div>

      <div class="relative flex shrink-0 items-center justify-center px-5 pb-4 pt-1">
        <button
          type="button"
          @click="closeDrawer"
          class="touch-target absolute start-3 top-0 flex h-10 w-10 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--color-surface-soft)] hover:text-[var(--color-brand-red)] active:scale-[0.97]"
          aria-label="بستن سوالات پرتکرار"
        >
          <X :size="20" aria-hidden="true" />
        </button>

        <div class="flex items-center gap-2.5">
          <span class="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-brand-red-soft)] text-[var(--color-brand-red)]">
            <MessageCircleQuestion :size="18" :stroke-width="1.9" aria-hidden="true" />
          </span>
          <div class="text-start">
            <h2 id="faq-drawer-title" class="text-sm font-bold text-[var(--color-text-primary)]">
              سوالات پرتکرار
            </h2>
            <p class="text-[11px] text-[var(--color-text-secondary)]">
              هر چیزی که خوبه قبل از سفارش بدونی
            </p>
          </div>
        </div>
      </div>

      <div
        ref="scrollRef"
        class="flex-1 overflow-y-auto overscroll-contain border-t border-[var(--color-border-subtle)] px-5 py-4"
      >
        <Transition name="t-fade" mode="out-in">
          <div v-if="currentPage" :key="currentPage.id">
            <div class="mb-3 flex items-center justify-between gap-3">
              <h3 class="text-xs font-bold text-[var(--color-text-primary)]">
                {{ currentPage.title }}
              </h3>
              <span class="text-[11px] font-medium text-[var(--color-text-muted)]">
                صفحه {{ toPersianDigits(pageIndex + 1) }} از {{ toPersianDigits(pages.length) }}
              </span>
            </div>

            <div class="space-y-2">
              <div
                v-for="(entry, entryIndex) in currentPage.entries"
                :key="entry.id"
                class="overflow-hidden rounded-2xl border transition-[border-color,background-color] duration-200 ease-[var(--ease-out)]"
                :class="
                  openEntryId === entry.id
                    ? 'border-[var(--color-brand-red)]/35 bg-[var(--color-brand-red-soft)]/40'
                    : 'border-[var(--color-border-subtle)] bg-white'
                "
              >
                <button
                  type="button"
                  class="flex w-full items-start gap-2.5 px-4 py-3.5 text-start"
                  :aria-expanded="openEntryId === entry.id"
                  :aria-controls="`faq-answer-${entry.id}`"
                  @click="toggleEntry(entry.id)"
                >
                  <span
                    class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                    :class="
                      openEntryId === entry.id
                        ? 'bg-[var(--color-brand-red)] text-white'
                        : 'bg-[var(--color-surface-soft)] text-[var(--color-text-secondary)]'
                    "
                    aria-hidden="true"
                  >
                    {{ toPersianDigits(entryIndex + 1) }}
                  </span>
                  <span class="flex-1 text-xs font-bold leading-6 text-[var(--color-text-primary)]">
                    {{ entry.question }}
                  </span>
                  <Plus
                    :size="15"
                    aria-hidden="true"
                    class="mt-1 shrink-0 text-[var(--color-text-secondary)] transition-transform duration-200 ease-[var(--ease-out)]"
                    :class="openEntryId === entry.id ? 'rotate-45 text-[var(--color-brand-red)]' : ''"
                  />
                </button>

                <Transition name="t-collapse">
                  <div v-if="openEntryId === entry.id" class="collapse-grid">
                    <div class="overflow-hidden">
                      <p
                        :id="`faq-answer-${entry.id}`"
                        class="px-4 pb-4 ps-11 text-xs leading-6 text-[var(--color-text-secondary)]"
                      >
                        {{ entry.answer }}
                      </p>
                    </div>
                  </div>
                </Transition>
              </div>
            </div>
          </div>
        </Transition>
      </div>

      <div class="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface-warm)] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <button
          type="button"
          :disabled="isFirstPage"
          @click="goToPage(pageIndex - 1)"
          class="touch-target flex h-10 items-center gap-1 rounded-full px-3 text-xs font-bold text-[var(--color-text-primary)] transition-[background-color,opacity,transform] duration-150 ease-[var(--ease-out)] hover:bg-white active:scale-[0.97] disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronRight :size="16" aria-hidden="true" />
          <span>قبلی</span>
        </button>

        <div class="flex items-center gap-1.5">
          <button
            v-for="(page, index) in pages"
            :key="page.id"
            type="button"
            @click="goToPage(index)"
            :aria-label="`رفتن به صفحه ${toPersianDigits(index + 1)}: ${page.title}`"
            :aria-current="pageIndex === index ? 'true' : undefined"
            class="h-2.5 rounded-full transition-[width,background-color] duration-200 ease-[var(--ease-out)]"
            :class="
              pageIndex === index
                ? 'w-6 bg-[var(--color-brand-red)]'
                : 'w-2.5 bg-[var(--color-border-subtle)] hover:bg-[var(--color-text-muted)]/40'
            "
          />
        </div>

        <button
          type="button"
          :disabled="isLastPage"
          @click="goToPage(pageIndex + 1)"
          class="touch-target flex h-10 items-center gap-1 rounded-full px-3 text-xs font-bold text-[var(--color-text-primary)] transition-[background-color,opacity,transform] duration-150 ease-[var(--ease-out)] hover:bg-white active:scale-[0.97] disabled:pointer-events-none disabled:opacity-35"
        >
          <span>بعدی</span>
          <ChevronLeft :size="16" aria-hidden="true" />
        </button>
      </div>
    </section>
  </Transition>
</template>
