<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { Search, X } from 'lucide-vue-next'
import { cn } from '~/utils/cn'

const props = withDefaults(
  defineProps<{
    expandDirection?: 'left' | 'right'
    placeholder?: string
    modelValue?: string
    width?: number
    defaultOpen?: boolean
    variant?: 'light' | 'soft' | 'dark'
    disabled?: boolean
    label?: string
  }>(),
  {
    expandDirection: 'left',
    placeholder: 'جستجو...',
    width: 280,
    defaultOpen: false,
    variant: 'light',
    disabled: false,
    label: 'جستجو',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  search: [value: string]
  open: []
  close: []
}>()

const COLLAPSED_SIZE = 40
const uid = useId()

const open = ref(props.defaultOpen)
const innerValue = ref('')
const containerRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
let focusTimer: ReturnType<typeof setTimeout> | null = null

const isControlled = computed(() => props.modelValue !== undefined)

const value = computed({
  get: () => (isControlled.value ? props.modelValue ?? '' : innerValue.value),
  set: (next: string) => {
    if (isControlled.value) emit('update:modelValue', next)
    else innerValue.value = next
  },
})

const expandsLeft = computed(() => props.expandDirection === 'left')

const iconSideClass = computed(() => (expandsLeft.value ? 'right-3' : 'left-3'))
const placeholderSideClass = computed(() => (expandsLeft.value ? 'right-11' : 'left-11'))
const inputSideClass = computed(() => (expandsLeft.value ? 'pr-11 pl-10' : 'pl-11 pr-10'))
const submitSideClass = computed(() => (expandsLeft.value ? 'left-0' : 'right-0'))

const triggerClasses = computed(() =>
  cn(
    'absolute inset-0 z-20 grid place-items-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
    props.variant === 'dark' &&
      'border-white/15 bg-white/5 text-white hover:border-[var(--color-brand-red)] hover:bg-[var(--color-brand-red)]',
    props.variant === 'soft' &&
      'border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] text-[var(--color-text-secondary)] hover:border-[var(--color-brand-red)] hover:text-[var(--color-brand-red)]',
    props.variant === 'light' &&
      'border-[var(--color-border-subtle)] bg-white text-[var(--color-text-secondary)] hover:border-[var(--color-brand-red)] hover:text-[var(--color-brand-red)]',
  ),
)

const panelClasses = computed(() =>
  cn(
    'absolute top-0 z-10 flex h-10 max-w-[calc(100vw-2rem)] items-center overflow-hidden rounded-full border',
    expandsLeft.value ? 'right-0' : 'left-0',
    props.variant === 'dark'
      ? 'border-white/10 bg-white text-[var(--color-text-primary)] shadow-[var(--shadow-lg)]'
      : 'border-[var(--color-border-subtle)] bg-white text-[var(--color-text-primary)] shadow-[var(--shadow-sm)]',
  ),
)

const panelStyle = computed(() => ({
  width: `${open.value ? props.width : COLLAPSED_SIZE}px`,
}))

const close = (returnFocus = false) => {
  if (!open.value) return
  const hadFocus = containerRef.value?.contains(document.activeElement) ?? false
  open.value = false
  if (!isControlled.value) innerValue.value = ''
  emit('close')
  if (returnFocus || hadFocus) {
    nextTick(() => triggerRef.value?.focus())
  }
}

const openBar = () => {
  if (props.disabled) return
  open.value = true
  emit('open')
  if (focusTimer) clearTimeout(focusTimer)
  focusTimer = setTimeout(() => inputRef.value?.focus(), 120)
}

const toggle = () => {
  if (open.value) close(true)
  else openBar()
}

const submit = () => {
  emit('search', value.value.trim())
}

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && open.value) {
    event.stopPropagation()
    close(true)
    return
  }
  if (event.key === 'Enter' && open.value) {
    event.preventDefault()
    submit()
  }
}

const handleDocumentPointerDown = (event: PointerEvent) => {
  if (!open.value) return
  if (containerRef.value?.contains(event.target as Node)) return
  if (value.value === '') close()
}

onMounted(() => document.addEventListener('pointerdown', handleDocumentPointerDown))

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  if (focusTimer) clearTimeout(focusTimer)
})
</script>

<template>
  <div
    ref="containerRef"
    role="search"
    class="relative inline-block align-middle"
    :style="{ width: `${COLLAPSED_SIZE}px`, height: `${COLLAPSED_SIZE}px` }"
    @keydown="handleKeydown"
  >
    <button
      ref="triggerRef"
      type="button"
      :disabled="disabled"
      :aria-label="open ? 'بستن جستجو' : label"
      :aria-expanded="open"
      :aria-controls="`${uid}-panel`"
      :class="triggerClasses"
      @click="toggle"
    >
      <Transition name="esb-icon" mode="out-in">
        <X v-if="open" key="close" class="size-4" aria-hidden="true" />
        <Search v-else key="search" class="size-4" aria-hidden="true" />
      </Transition>
    </button>

    <div
      :id="`${uid}-panel`"
      :class="[panelClasses, !open && 'esb-panel--closed']"
      :style="panelStyle"
      :aria-hidden="!open"
      :inert="!open || undefined"
      class="esb-panel"
    >
      <span :class="['pointer-events-none absolute z-10 text-[var(--color-text-muted)]', iconSideClass]">
        <Search class="size-4" aria-hidden="true" />
      </span>

      <input
        ref="inputRef"
        :value="value"
        type="search"
        :placeholder="placeholder"
        :aria-label="label"
        enterkeyhint="search"
        autocomplete="off"
        :class="[
          'h-10 w-full min-w-0 bg-transparent text-sm text-[var(--color-text-primary)] outline-none placeholder:text-transparent',
          inputSideClass,
        ]"
        @input="value = ($event.target as HTMLInputElement).value"
      />

      <span
        v-if="!value"
        aria-hidden="true"
        :class="[
          'pointer-events-none absolute top-1/2 max-w-[calc(100%-5rem)] -translate-y-1/2 truncate text-sm text-[var(--color-text-muted)] transition-opacity duration-150 ease-[var(--ease-out)]',
          placeholderSideClass,
          open ? 'opacity-100' : 'opacity-0',
        ]"
      >
        {{ placeholder }}
      </span>

      <button
        type="button"
        :class="[
          'grid h-10 w-10 shrink-0 place-items-center text-[var(--color-text-muted)] transition-colors duration-150 ease-[var(--ease-out)] hover:text-[var(--color-brand-red)]',
          submitSideClass,
        ]"
        aria-label="جستجو"
        tabindex="-1"
        @click="submit"
      >
        <Search class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.esb-panel {
  transition:
    width 220ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    opacity 160ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    visibility 0s linear 0s;
}

.esb-panel--closed {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    width 200ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    opacity 120ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    visibility 0s linear 200ms;
}

.esb-icon-enter-active,
.esb-icon-leave-active {
  transition:
    opacity 120ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    transform 120ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

.esb-icon-enter-from,
.esb-icon-leave-to {
  opacity: 0;
  transform: scale(0.9);
}

@media (prefers-reduced-motion: reduce) {
  .esb-panel,
  .esb-panel--closed,
  .esb-icon-enter-active,
  .esb-icon-leave-active {
    transition-duration: 1ms;
  }
}
</style>
