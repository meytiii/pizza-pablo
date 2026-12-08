<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CalendarRange, ChevronLeft, ChevronRight, X } from 'lucide-vue-next'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import {
  JALALI_MONTH_NAMES,
  getJalaliMonthDays,
  getTodayJalali,
  isoToJalali,
  jalaliToGregorian,
  jalaliToIso,
} from '~/utils/jalali'

interface RangeCell {
  jy: number
  jm: number
  jd: number
  iso: string
  inMonth: boolean
  isToday: boolean
  isDisabled: boolean
}

const props = withDefaults(
  defineProps<{
    from?: string | null
    to?: string | null
    label?: string
    placeholder?: string
    id?: string
    min?: string
    max?: string
    error?: boolean
    disabled?: boolean
    clearable?: boolean
    size?: 'sm' | 'md'
  }>(),
  {
    from: '',
    to: '',
    label: '',
    placeholder: 'انتخاب بازه تاریخ (شمسی)',
    id: undefined,
    min: undefined,
    max: undefined,
    error: false,
    disabled: false,
    clearable: true,
    size: 'md',
  }
)

const emit = defineEmits<{
  'update:from': [value: string]
  'update:to': [value: string]
}>()

const { toPersianDigits } = usePersian()

const WEEK_DAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const

const isOpen = ref(false)
const controlRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const hoveredIso = ref<string | null>(null)
const popupStyle = ref<Record<string, string>>({})

const todayJalali = getTodayJalali()
const todayIso = jalaliToIso(todayJalali.jy, todayJalali.jm, todayJalali.jd)

const anchorJalali = isoToJalali(props.from) ?? todayJalali
const viewYear = ref(anchorJalali.jy)
const viewMonth = ref(anchorJalali.jm)

const formatJalaliDisplay = (iso: string | null | undefined): string => {
  const parsed = isoToJalali(iso)
  if (!parsed) return ''
  const formatted = `${parsed.jy}/${String(parsed.jm).padStart(2, '0')}/${String(parsed.jd).padStart(2, '0')}`
  return toPersianDigits(formatted)
}

const displayText = computed(() => {
  const start = formatJalaliDisplay(props.from)
  const end = formatJalaliDisplay(props.to)
  if (start && end) return `${start} تا ${end}`
  if (start) return `از ${start}`
  return ''
})

watch(
  () => props.from,
  (value) => {
    const parsed = isoToJalali(value)
    if (parsed) {
      viewYear.value = parsed.jy
      viewMonth.value = parsed.jm
    }
  }
)

const minYear = computed(() => {
  const parsedMin = props.min ? isoToJalali(props.min) : null
  return parsedMin ? parsedMin.jy : todayJalali.jy - 110
})

const maxYear = computed(() => {
  const parsedMax = props.max ? isoToJalali(props.max) : null
  return parsedMax ? parsedMax.jy : todayJalali.jy + 10
})

const yearOptions = computed(() => {
  const years: number[] = []
  for (let y = maxYear.value; y >= minYear.value; y--) {
    years.push(y)
  }
  return years
})

const monthOptions = JALALI_MONTH_NAMES.map((monthName, index) => ({ value: index + 1, label: monthName }))

const yearSelectOptions = computed(() =>
  yearOptions.value.map(year => ({ value: year, label: toPersianDigits(year) })),
)

const isIsoDisabled = (iso: string): boolean => {
  if (props.min && iso < props.min) return true
  if (props.max && iso > props.max) return true
  return false
}

const getFirstWeekdayOfJalaliMonth = (jy: number, jm: number): number => {
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, 1)
  const jsDay = new Date(gy, gm - 1, gd).getDay()
  return (jsDay + 1) % 7
}

const weeks = computed<RangeCell[][]>(() => {
  const jy = viewYear.value
  const jm = viewMonth.value
  const daysInMonth = getJalaliMonthDays(jy, jm)
  const firstWeekday = getFirstWeekdayOfJalaliMonth(jy, jm)

  const prevMonth = jm === 1 ? 12 : jm - 1
  const prevYear = jm === 1 ? jy - 1 : jy
  const prevMonthDays = getJalaliMonthDays(prevYear, prevMonth)

  const nextMonth = jm === 12 ? 1 : jm + 1
  const nextYear = jm === 12 ? jy + 1 : jy

  const cells: RangeCell[] = []

  for (let i = firstWeekday - 1; i >= 0; i--) {
    const jd = prevMonthDays - i
    const iso = jalaliToIso(prevYear, prevMonth, jd)
    cells.push({
      jy: prevYear,
      jm: prevMonth,
      jd,
      iso,
      inMonth: false,
      isToday: iso === todayIso,
      isDisabled: isIsoDisabled(iso),
    })
  }

  for (let jd = 1; jd <= daysInMonth; jd++) {
    const iso = jalaliToIso(jy, jm, jd)
    cells.push({
      jy,
      jm,
      jd,
      iso,
      inMonth: true,
      isToday: iso === todayIso,
      isDisabled: isIsoDisabled(iso),
    })
  }

  const remaining = (7 - (cells.length % 7)) % 7
  for (let jd = 1; jd <= remaining; jd++) {
    const iso = jalaliToIso(nextYear, nextMonth, jd)
    cells.push({
      jy: nextYear,
      jm: nextMonth,
      jd,
      iso,
      inMonth: false,
      isToday: iso === todayIso,
      isDisabled: isIsoDisabled(iso),
    })
  }

  const rows: RangeCell[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7))
  }
  return rows
})

const rangeText = computed(
  () => `${JALALI_MONTH_NAMES[viewMonth.value - 1]} ${toPersianDigits(viewYear.value)}`,
)

const previewEnd = computed(() => {
  if (!props.from || props.to || !hoveredIso.value) return null
  return hoveredIso.value >= props.from ? hoveredIso.value : null
})

const isStart = (iso: string): boolean => Boolean(props.from) && iso === props.from
const isEnd = (iso: string): boolean => Boolean(props.to) && iso === props.to
const isBetween = (iso: string): boolean =>
  Boolean(props.from && props.to) && iso > (props.from as string) && iso < (props.to as string)
const isPreview = (iso: string): boolean =>
  Boolean(previewEnd.value && props.from) && iso > (props.from as string) && iso <= (previewEnd.value as string)

const cellClass = (cell: RangeCell): string => {
  if (isStart(cell.iso) || isEnd(cell.iso)) {
    return 'bg-[var(--color-brand-red)] font-bold text-white'
  }
  if (isBetween(cell.iso) || isPreview(cell.iso)) {
    return 'bg-[var(--color-brand-red-soft)] text-[var(--color-brand-red)]'
  }
  if (cell.isDisabled) {
    return 'cursor-not-allowed text-[var(--color-text-muted)]/40'
  }
  if (cell.inMonth) {
    return 'text-[var(--color-text-primary)] hover:bg-[var(--color-brand-red-soft)] hover:text-[var(--color-brand-red)]'
  }
  return 'text-[var(--color-text-muted)]/70 hover:bg-[var(--color-surface-soft)]'
}

const edgeClass = (cell: RangeCell): string => {
  const start = isStart(cell.iso)
  const end = isEnd(cell.iso)
  if (start && end) return 'rounded-lg'
  if (start) return 'rounded-s-lg rounded-e-none'
  if (end) return 'rounded-e-lg rounded-s-none'
  if (isBetween(cell.iso) || isPreview(cell.iso)) return 'rounded-none'
  return 'rounded-lg'
}

const updatePopupPosition = () => {
  if (!controlRef.value || typeof window === 'undefined') return
  const rect = controlRef.value.getBoundingClientRect()
  const popupWidth = Math.min(344, window.innerWidth - 24)
  const spaceBelow = window.innerHeight - rect.bottom
  const openAbove = spaceBelow < 420 && rect.top > 420
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - popupWidth - 12))

  popupStyle.value = {
    position: 'fixed',
    top: openAbove ? `${Math.max(12, rect.top - 8)}px` : `${rect.bottom + 8}px`,
    left: `${left}px`,
    width: `${popupWidth}px`,
    translate: openAbove ? '0 -100%' : 'none',
    transformOrigin: openAbove ? 'bottom center' : 'top center',
    zIndex: '70',
  }
}

const openPopup = async () => {
  if (props.disabled || isOpen.value) return
  const parsed = isoToJalali(props.from) ?? isoToJalali(props.to)
  if (parsed) {
    viewYear.value = parsed.jy
    viewMonth.value = parsed.jm
  }
  hoveredIso.value = null
  isOpen.value = true
  await nextTick()
  updatePopupPosition()
}

const closePopup = () => {
  isOpen.value = false
  hoveredIso.value = null
}

const togglePopup = () => {
  if (isOpen.value) closePopup()
  else void openPopup()
}

let closeTimer: ReturnType<typeof setTimeout> | null = null

const scheduleClose = () => {
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = setTimeout(() => {
    closePopup()
    closeTimer = null
  }, 160)
}

const handlePrev = () => {
  if (viewMonth.value === 1) {
    viewMonth.value = 12
    viewYear.value -= 1
  } else {
    viewMonth.value -= 1
  }
}

const handleNext = () => {
  if (viewMonth.value === 12) {
    viewMonth.value = 1
    viewYear.value += 1
  } else {
    viewMonth.value += 1
  }
}

const selectDay = (cell: RangeCell) => {
  if (cell.isDisabled) return
  if (!props.from || props.to) {
    emit('update:from', cell.iso)
    emit('update:to', '')
    return
  }
  if (cell.iso < props.from) {
    emit('update:from', cell.iso)
    return
  }
  emit('update:to', cell.iso)
  scheduleClose()
}

const clearRange = () => {
  if (props.disabled) return
  emit('update:from', '')
  emit('update:to', '')
  closePopup()
}

const onDocumentPointerDown = (event: MouseEvent) => {
  if (!isOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (controlRef.value?.contains(target) || contentRef.value?.contains(target)) return
  closePopup()
}

const onDocumentKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isOpen.value) closePopup()
}

onMounted(() => {
  document.addEventListener('mousedown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeyDown)
  window.addEventListener('resize', updatePopupPosition)
  window.addEventListener('scroll', updatePopupPosition, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeyDown)
  window.removeEventListener('resize', updatePopupPosition)
  window.removeEventListener('scroll', updatePopupPosition, true)
  if (closeTimer) clearTimeout(closeTimer)
})
</script>

<template>
  <div class="w-full font-sans">
    <label
      v-if="label"
      :for="id"
      class="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-primary)]"
    >
      <CalendarRange class="h-3.5 w-3.5 text-[var(--color-text-muted)]" aria-hidden="true" />
      <span>{{ label }}</span>
    </label>

    <div
      ref="controlRef"
      class="field-shell flex items-center gap-1.5 rounded-xl border bg-white"
      :class="[
        size === 'sm' ? 'px-2.5 py-1.5' : 'px-3 py-2',
        error ? 'border-[var(--color-danger)]' : 'border-[var(--color-border-subtle)]',
        disabled ? 'pointer-events-none bg-[var(--color-surface-soft)] opacity-60' : '',
      ]"
    >
      <input
        :id="id"
        :value="displayText"
        type="text"
        readonly
        :placeholder="placeholder"
        :disabled="disabled"
        class="field-inset min-w-0 flex-1 cursor-pointer bg-transparent text-start text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)]"
        :class="size === 'sm' ? 'text-xs' : 'text-sm'"
        :aria-expanded="isOpen"
        aria-haspopup="dialog"
        @focus="openPopup"
        @click="openPopup"
        @keydown.enter.prevent="togglePopup"
        @keydown.space.prevent="togglePopup"
      />

      <button
        v-if="clearable && (from || to)"
        type="button"
        aria-label="پاک کردن بازه تاریخ"
        class="rounded-lg p-1.5 text-[var(--color-brand-red)] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--color-brand-red-soft)] active:scale-[0.95]"
        @click="clearRange"
      >
        <X :size="size === 'sm' ? 14 : 16" aria-hidden="true" />
      </button>

      <button
        type="button"
        aria-label="باز کردن تقویم شمسی"
        :aria-expanded="isOpen"
        class="rounded-lg p-1.5 text-[var(--color-text-secondary)] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--color-surface-warm)] hover:text-[var(--color-brand-red)] active:scale-[0.95]"
        @click="togglePopup"
      >
        <CalendarRange :size="size === 'sm' ? 16 : 18" aria-hidden="true" />
      </button>
    </div>

    <Teleport to="body">
      <Transition name="t-pop">
        <div
          v-if="isOpen"
          ref="contentRef"
          :style="popupStyle"
          dir="rtl"
          role="dialog"
          aria-label="تقویم هجری شمسی برای انتخاب بازه تاریخ"
          class="font-sans rounded-2xl border border-[var(--color-border-subtle)] bg-white p-3.5 shadow-[var(--shadow-lg)]"
        >
          <div class="mb-3 flex gap-2">
            <div class="flex-1">
              <AnimatedDropdown
                v-model.number="viewMonth"
                :options="monthOptions"
                label="انتخاب ماه"
                size="sm"
                variant="soft"
                :teleport="false"
                block
                class="rounded-lg px-2 py-1.5 text-xs"
              />
            </div>

            <div class="flex-1">
              <AnimatedDropdown
                v-model.number="viewYear"
                :options="yearSelectOptions"
                label="انتخاب سال"
                size="sm"
                variant="soft"
                :teleport="false"
                block
                class="rounded-lg px-2 py-1.5 text-xs"
              />
            </div>
          </div>

          <div class="mb-2.5 flex items-center justify-between text-xs font-bold text-[var(--color-text-primary)]">
            <button
              type="button"
              aria-label="ماه قبل"
              class="rounded-lg p-1.5 text-[var(--color-text-secondary)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--color-surface-warm)] hover:text-[var(--color-brand-red)] active:scale-[0.95]"
              @click="handlePrev"
            >
              <ChevronRight :size="18" aria-hidden="true" />
            </button>

            <span class="rounded-lg px-2.5 py-1 text-xs font-bold">
              {{ rangeText }}
            </span>

            <button
              type="button"
              aria-label="ماه بعد"
              class="rounded-lg p-1.5 text-[var(--color-text-secondary)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--color-surface-warm)] hover:text-[var(--color-brand-red)] active:scale-[0.95]"
              @click="handleNext"
            >
              <ChevronLeft :size="18" aria-hidden="true" />
            </button>
          </div>

          <table class="w-full border-collapse text-center text-xs">
            <thead>
              <tr>
                <th
                  v-for="dayName in WEEK_DAYS_SHORT"
                  :key="dayName"
                  scope="col"
                  class="pb-1.5 text-[11px] font-semibold text-[var(--color-text-muted)]"
                >
                  {{ dayName }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(week, wIdx) in weeks" :key="wIdx">
                <td v-for="cell in week" :key="cell.iso" class="p-0">
                  <button
                    type="button"
                    :disabled="cell.isDisabled"
                    :aria-label="formatJalaliDisplay(cell.iso)"
                    :aria-current="isStart(cell.iso) || isEnd(cell.iso) ? 'date' : undefined"
                    class="flex h-9 w-full items-center justify-center text-xs transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)]"
                    :class="[cellClass(cell), edgeClass(cell)]"
                    @click="selectDay(cell)"
                    @mouseenter="hoveredIso = cell.iso"
                    @mouseleave="hoveredIso = null"
                  >
                    <span
                      class="flex h-7 w-7 items-center justify-center rounded-md"
                      :class="
                        cell.isToday && !isStart(cell.iso) && !isEnd(cell.iso)
                          ? 'border border-[var(--color-brand-black)]/25 font-bold'
                          : ''
                      "
                    >
                      {{ toPersianDigits(cell.jd) }}
                    </span>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>

          <div class="mt-3 flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2.5">
            <p class="text-[11px] font-semibold text-[var(--color-text-secondary)]">
              <template v-if="displayText">{{ displayText }}</template>
              <template v-else>روز شروع و پایان بازه را انتخاب کنید.</template>
            </p>

            <button
              v-if="from || to"
              type="button"
              class="touch-target shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold text-[var(--color-brand-red)] transition-colors hover:bg-[var(--color-brand-red-soft)]"
              @click="clearRange"
            >
              پاک کردن
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
