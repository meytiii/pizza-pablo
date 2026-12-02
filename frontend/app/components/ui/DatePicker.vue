<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-vue-next'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import {
  JALALI_MONTH_NAMES,
  getJalaliMonthDays,
  getTodayJalali,
  isoToJalali,
  jalaliToGregorian,
  jalaliToIso,
} from '~/utils/jalali'

interface CalendarCell {
  jy: number
  jm: number
  jd: number
  iso: string
  inMonth: boolean
  isToday: boolean
  isSelected: boolean
  isDisabled: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue?: string | null
    label?: string
    placeholder?: string
    id?: string
    max?: string
    min?: string
    error?: boolean
    disabled?: boolean
    clearable?: boolean
    size?: 'sm' | 'md'
  }>(),
  {
    modelValue: '',
    label: '',
    placeholder: 'انتخاب تاریخ (شمسی)',
    id: undefined,
    max: undefined,
    min: undefined,
    error: false,
    disabled: false,
    clearable: true,
    size: 'md',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { toEnglishDigits, toPersianDigits } = usePersian()

const WEEK_DAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const

const isOpen = ref(false)
const activeView = ref<'day' | 'month' | 'year'>('day')
const controlRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)

const todayJalali = getTodayJalali()
const todayIso = jalaliToIso(todayJalali.jy, todayJalali.jm, todayJalali.jd)

const initialJalali = isoToJalali(props.modelValue) ?? todayJalali
const viewYear = ref(initialJalali.jy)
const viewMonth = ref(initialJalali.jm)
const inputText = ref('')

const popupStyle = ref<Record<string, string>>({})

const formatJalaliDisplay = (iso: string | null | undefined): string => {
  const parsed = isoToJalali(iso)
  if (!parsed) return ''
  const formatted = `${parsed.jy}/${String(parsed.jm).padStart(2, '0')}/${String(parsed.jd).padStart(2, '0')}`
  return toPersianDigits(formatted)
}

watch(
  () => props.modelValue,
  (val) => {
    inputText.value = formatJalaliDisplay(val)
    const parsed = isoToJalali(val)
    if (parsed) {
      viewYear.value = parsed.jy
      viewMonth.value = parsed.jm
    }
  },
  { immediate: true }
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

const weeks = computed<CalendarCell[][]>(() => {
  const jy = viewYear.value
  const jm = viewMonth.value
  const daysInMonth = getJalaliMonthDays(jy, jm)
  const firstWeekday = getFirstWeekdayOfJalaliMonth(jy, jm)

  const prevMonth = jm === 1 ? 12 : jm - 1
  const prevYear = jm === 1 ? jy - 1 : jy
  const prevMonthDays = getJalaliMonthDays(prevYear, prevMonth)

  const nextMonth = jm === 12 ? 1 : jm + 1
  const nextYear = jm === 12 ? jy + 1 : jy

  const cells: CalendarCell[] = []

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
      isSelected: iso === props.modelValue,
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
      isSelected: iso === props.modelValue,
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
      isSelected: iso === props.modelValue,
      isDisabled: isIsoDisabled(iso),
    })
  }

  const rows: CalendarCell[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7))
  }
  return rows
})

const yearGridStart = computed(() => Math.floor(viewYear.value / 12) * 12)

const yearsGrid = computed(() => {
  const start = yearGridStart.value
  const rows: number[][] = []
  for (let r = 0; r < 3; r++) {
    const row: number[] = []
    for (let c = 0; c < 4; c++) {
      row.push(start + r * 4 + c)
    }
    rows.push(row)
  }
  return rows
})

const monthsGrid = computed(() => {
  const rows: { value: number; label: string }[][] = []
  for (let r = 0; r < 3; r++) {
    const row: { value: number; label: string }[] = []
    for (let c = 0; c < 4; c++) {
      const idx = r * 4 + c
      row.push({ value: idx + 1, label: JALALI_MONTH_NAMES[idx] ?? '' })
    }
    rows.push(row)
  }
  return rows
})

const rangeText = computed(() => {
  if (activeView.value === 'day') {
    return `${JALALI_MONTH_NAMES[viewMonth.value - 1]} ${toPersianDigits(viewYear.value)}`
  }
  if (activeView.value === 'month') {
    return toPersianDigits(viewYear.value)
  }
  return `${toPersianDigits(yearGridStart.value)} - ${toPersianDigits(yearGridStart.value + 11)}`
})

const updatePopupPosition = () => {
  if (!controlRef.value || typeof window === 'undefined') return
  const rect = controlRef.value.getBoundingClientRect()
  const popupWidth = Math.min(340, window.innerWidth - 24)
  const spaceBelow = window.innerHeight - rect.bottom
  const openAbove = spaceBelow < 340 && rect.top > 340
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
  if (props.disabled) return
  const parsed = isoToJalali(props.modelValue)
  if (parsed) {
    viewYear.value = parsed.jy
    viewMonth.value = parsed.jm
  } else if (props.max) {
    const parsedMax = isoToJalali(props.max)
    if (parsedMax && viewYear.value > parsedMax.jy) {
      viewYear.value = parsedMax.jy
      viewMonth.value = parsedMax.jm
    }
  }
  activeView.value = 'day'
  isOpen.value = true
  await nextTick()
  updatePopupPosition()
}

const closePopup = () => {
  isOpen.value = false
}

const togglePopup = () => {
  if (isOpen.value) {
    closePopup()
  } else {
    openPopup()
  }
}

const handlePrev = () => {
  if (activeView.value === 'day') {
    if (viewMonth.value === 1) {
      viewMonth.value = 12
      viewYear.value -= 1
    } else {
      viewMonth.value -= 1
    }
  } else if (activeView.value === 'month') {
    viewYear.value -= 1
  } else {
    viewYear.value -= 12
  }
}

const handleNext = () => {
  if (activeView.value === 'day') {
    if (viewMonth.value === 12) {
      viewMonth.value = 1
      viewYear.value += 1
    } else {
      viewMonth.value += 1
    }
  } else if (activeView.value === 'month') {
    viewYear.value += 1
  } else {
    viewYear.value += 12
  }
}

const cycleView = () => {
  if (activeView.value === 'day') activeView.value = 'month'
  else if (activeView.value === 'month') activeView.value = 'year'
  else activeView.value = 'day'
}

const selectDay = (cell: CalendarCell) => {
  if (cell.isDisabled) return
  emit('update:modelValue', cell.iso)
  closePopup()
}

const selectMonth = (monthValue: number) => {
  viewMonth.value = monthValue
  activeView.value = 'day'
}

const selectYear = (yearValue: number) => {
  viewYear.value = yearValue
  activeView.value = 'month'
}

const clearDate = () => {
  if (props.disabled) return
  inputText.value = ''
  emit('update:modelValue', '')
}

const commitManualInput = () => {
  const normalized = toEnglishDigits(inputText.value).trim()
  if (!normalized) {
    emit('update:modelValue', '')
    return
  }
  const match = normalized.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/)
  if (!match) {
    inputText.value = formatJalaliDisplay(props.modelValue)
    return
  }
  const jy = Number(match[1])
  const jm = Number(match[2])
  const jd = Number(match[3])
  if (jy < 1200 || jy > 1500 || jm < 1 || jm > 12) {
    inputText.value = formatJalaliDisplay(props.modelValue)
    return
  }
  const maxD = getJalaliMonthDays(jy, jm)
  if (jd < 1 || jd > maxD) {
    inputText.value = formatJalaliDisplay(props.modelValue)
    return
  }
  const iso = jalaliToIso(jy, jm, jd)
  if (isIsoDisabled(iso)) {
    inputText.value = formatJalaliDisplay(props.modelValue)
    return
  }
  emit('update:modelValue', iso)
}

const onDocumentPointerDown = (event: MouseEvent) => {
  if (!isOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (controlRef.value?.contains(target) || contentRef.value?.contains(target)) return
  closePopup()
}

const onDocumentKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isOpen.value) {
    closePopup()
  }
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
})
</script>

<template>
  <div class="w-full font-sans">
    <label
      v-if="label"
      :for="id"
      class="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#141414]"
    >
      <Calendar class="h-3.5 w-3.5 text-[#737373]" aria-hidden="true" />
      <span>{{ label }}</span>
    </label>

    <div
      ref="controlRef"
      class="flex items-center gap-1.5 rounded-xl border bg-white transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out)] focus-within:ring-2 focus-within:ring-[#C81E1E]/20"
      :class="[
        size === 'sm' ? 'px-2.5 py-1.5' : 'px-3 py-2',
        error ? 'border-[#C81E1E]' : 'border-[#D4D4D4] focus-within:border-[#C81E1E]',
        disabled ? 'opacity-60 pointer-events-none bg-[#F3F1ED]' : '',
      ]"
    >
      <input
        :id="id"
        v-model="inputText"
        type="text"
        dir="ltr"
        inputmode="numeric"
        :placeholder="placeholder"
        :disabled="disabled"
        class="min-w-0 flex-1 bg-transparent text-end text-[#141414] placeholder-[#737373]"
        :class="size === 'sm' ? 'text-xs' : 'text-sm'"
        @focus="openPopup"
        @blur="commitManualInput"
        @keydown.enter.prevent="commitManualInput"
      />

      <button
        v-if="clearable && modelValue"
        type="button"
        aria-label="پاک کردن تاریخ"
        class="rounded-lg p-1.5 text-[#C81E1E] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#FEF2F2] active:scale-[0.95]"
        @click="clearDate"
      >
        <X :size="size === 'sm' ? 14 : 16" aria-hidden="true" />
      </button>

      <button
        type="button"
        aria-label="باز کردن تقویم شمسی"
        :aria-expanded="isOpen"
        class="rounded-lg p-1.5 text-[#525252] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#FAF8F5] hover:text-[#C81E1E] active:scale-[0.95]"
        @click="togglePopup"
      >
        <Calendar :size="size === 'sm' ? 16 : 18" aria-hidden="true" />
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
          aria-label="تقویم هجری شمسی"
          class="font-sans rounded-2xl border border-[#E5E5E5] bg-white p-3.5 shadow-[0_12px_32px_rgba(20,20,20,0.10),0_4px_12px_rgba(0,0,0,0.05)]"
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
              @change="activeView = 'day'"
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
              @change="activeView = 'day'"
            />
          </div>
        </div>

        <div class="mb-2.5 flex items-center justify-between text-xs font-bold text-[#141414]">
          <button
            type="button"
            aria-label="قبلی"
            class="rounded-lg p-1.5 text-[#525252] transition-[background-color,color,transform] duration-150 hover:bg-[#FAF8F5] hover:text-[#C81E1E] active:scale-[0.95]"
            @click="handlePrev"
          >
            <ChevronRight :size="18" aria-hidden="true" />
          </button>

          <button
            type="button"
            class="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold text-[#141414] transition-colors hover:bg-[#FAF8F5] hover:text-[#C81E1E]"
            @click="cycleView"
          >
            {{ rangeText }}
          </button>

          <button
            type="button"
            aria-label="بعدی"
            class="rounded-lg p-1.5 text-[#525252] transition-[background-color,color,transform] duration-150 hover:bg-[#FAF8F5] hover:text-[#C81E1E] active:scale-[0.95]"
            @click="handleNext"
          >
            <ChevronLeft :size="18" aria-hidden="true" />
          </button>
        </div>

        <div v-if="activeView === 'day'">
          <table class="w-full border-collapse text-center text-xs">
            <thead>
              <tr>
                <th
                  v-for="dayName in WEEK_DAYS_SHORT"
                  :key="dayName"
                  scope="col"
                  class="pb-1.5 text-[11px] font-semibold text-[#737373]"
                >
                  {{ dayName }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(week, wIdx) in weeks" :key="wIdx">
                <td v-for="cell in week" :key="cell.iso" class="p-0.5">
                  <button
                    type="button"
                    :disabled="cell.isDisabled"
                    :aria-selected="cell.isSelected"
                    class="mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-xs transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95]"
                    :class="[
                      cell.isSelected
                        ? 'bg-[#C81E1E] font-bold text-white shadow-xs'
                        : cell.isDisabled
                          ? 'cursor-not-allowed text-[#D4D4D4]'
                          : cell.inMonth
                            ? 'text-[#141414] hover:bg-[#FEF2F2] hover:text-[#C81E1E]'
                            : 'text-[#A3A3A3] hover:bg-[#FAF8F5]',
                      cell.isToday && !cell.isSelected ? 'border border-[#141414]/30 font-bold' : '',
                    ]"
                    @click="selectDay(cell)"
                  >
                    {{ toPersianDigits(cell.jd) }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else-if="activeView === 'month'">
          <table class="w-full border-collapse text-center text-xs">
            <tbody>
              <tr v-for="(row, rIdx) in monthsGrid" :key="rIdx">
                <td v-for="m in row" :key="m.value" class="p-1">
                  <button
                    type="button"
                    class="w-full rounded-lg px-2 py-2 text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97]"
                    :class="
                      m.value === viewMonth
                        ? 'bg-[#C81E1E] font-bold text-white'
                        : 'text-[#141414] hover:bg-[#FEF2F2] hover:text-[#C81E1E]'
                    "
                    @click="selectMonth(m.value)"
                  >
                    {{ m.label }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else>
          <table class="w-full border-collapse text-center text-xs">
            <tbody>
              <tr v-for="(row, rIdx) in yearsGrid" :key="rIdx">
                <td v-for="y in row" :key="y" class="p-1">
                  <button
                    type="button"
                    class="w-full rounded-lg px-2 py-2 text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97]"
                    :class="
                      y === viewYear
                        ? 'bg-[#C81E1E] font-bold text-white'
                        : 'text-[#141414] hover:bg-[#FEF2F2] hover:text-[#C81E1E]'
                    "
                    @click="selectYear(y)"
                  >
                    {{ toPersianDigits(y) }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
