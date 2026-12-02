<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { usePersian } from '~/composables/usePersian'
import { cn } from '~/utils/cn'

const props = withDefaults(
  defineProps<{
    modelValue: string
    length?: number
    invalid?: boolean
    disabled?: boolean
    autofocus?: boolean
    ariaLabel?: string
  }>(),
  {
    length: 6,
    invalid: false,
    disabled: false,
    autofocus: true,
    ariaLabel: 'کد تایید',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  complete: [value: string]
}>()

const { toPersianDigits, toEnglishDigits } = usePersian()

const inputs = ref<(HTMLInputElement | null)[]>([])
const slots = ref<string[]>(Array.from({ length: props.length }, () => ''))

const slotIndexes = computed(() => Array.from({ length: props.length }, (_, index) => index))

const normalize = (value: string): string[] => {
  const chars = toEnglishDigits(value).replace(/\D/g, '').slice(0, props.length).split('')
  return Array.from({ length: props.length }, (_, index) => chars[index] ?? '')
}

watch(
  () => props.modelValue,
  value => {
    const next = normalize(value)
    if (next.join('') === slots.value.join('')) return
    slots.value = next
  }
)

const setInputRef = (element: Element | null, index: number) => {
  inputs.value[index] = element as HTMLInputElement | null
}

const focusSlot = (index: number) => {
  const clamped = Math.min(Math.max(index, 0), props.length - 1)
  const target = inputs.value[clamped]
  if (!target) return
  target.focus()
  target.select()
}

const commit = (next: string[]) => {
  slots.value = next
  const value = next.join('')
  emit('update:modelValue', value)
  if (next.every(digit => digit !== '')) {
    emit('complete', value)
  }
}

const writeDigits = (startIndex: number, raw: string) => {
  const chars = toEnglishDigits(raw).replace(/\D/g, '').split('')
  if (!chars.length) return
  const next = [...slots.value]
  let cursor = startIndex
  for (const char of chars) {
    if (cursor >= props.length) break
    next[cursor] = char
    cursor += 1
  }
  commit(next)
  focusSlot(cursor)
}

const handleInput = (event: Event, index: number) => {
  const target = event.target as HTMLInputElement
  const raw = toEnglishDigits(target.value).replace(/\D/g, '')
  target.value = toPersianDigits(slots.value[index] ?? '')
  if (!raw) {
    const next = [...slots.value]
    next[index] = ''
    commit(next)
    return
  }
  writeDigits(index, raw)
}

const handleKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'Backspace') {
    event.preventDefault()
    const next = [...slots.value]
    if (next[index]) {
      next[index] = ''
      commit(next)
      focusSlot(index)
      return
    }
    if (index > 0) {
      next[index - 1] = ''
      commit(next)
      focusSlot(index - 1)
    }
    return
  }

  if (event.key === 'Delete') {
    event.preventDefault()
    const next = [...slots.value]
    next[index] = ''
    commit(next)
    focusSlot(index)
    return
  }

  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    focusSlot(index - 1)
    return
  }

  if (event.key === 'ArrowRight') {
    event.preventDefault()
    focusSlot(index + 1)
    return
  }

  if (event.key === 'Home') {
    event.preventDefault()
    focusSlot(0)
    return
  }

  if (event.key === 'End') {
    event.preventDefault()
    focusSlot(props.length - 1)
  }
}

const selectContent = (event: Event) => {
  const target = event.target as HTMLInputElement
  target.select()
}

onMounted(async () => {
  if (!props.autofocus) return
  await nextTick()
  focusSlot(0)
})

defineExpose({
  focusFirst: () => focusSlot(0),
  focusLast: () => focusSlot(props.length - 1),
})
</script>

<template>
  <div dir="ltr" role="group" :aria-label="ariaLabel" class="flex items-center gap-2">
    <input
      v-for="index in slotIndexes"
      :key="index"
      :ref="element => setInputRef(element as Element | null, index)"
      :value="toPersianDigits(slots[index])"
      type="text"
      inputmode="numeric"
      pattern="[0-9۰-۹]*"
      :autocomplete="index === 0 ? 'one-time-code' : 'off'"
      autocorrect="off"
      autocapitalize="none"
      spellcheck="false"
      enterkeyhint="done"
      :disabled="disabled"
      :aria-label="`رقم ${toPersianDigits(index + 1)}`"
      :aria-invalid="invalid"
      :class="
        cn(
          'h-12 min-w-0 flex-1 rounded-xl border bg-white text-center text-lg font-bold text-[var(--color-text-primary)] transition-colors duration-200 focus:outline-none focus:ring-2',
          invalid
            ? 'border-[var(--color-danger)] focus:border-[var(--color-danger)] focus:ring-[var(--color-danger)]/20'
            : 'border-[var(--color-border-subtle)] focus:border-[var(--color-brand-red)] focus:ring-[var(--color-border-focus)]',
          disabled && 'opacity-60'
        )
      "
      @focus="selectContent"
      @click="selectContent"
      @input="handleInput($event, index)"
      @keydown="handleKeydown($event, index)"
    />
  </div>
</template>
