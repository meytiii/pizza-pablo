<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs, useId, watch } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import type { ClassValue } from 'clsx'
import { cn } from '~/utils/cn'

defineOptions({ inheritAttrs: false })

interface DropdownOption {
  value?: string | number | null
  label: string
  description?: string
  disabled?: boolean
  href?: string
}

const props = withDefaults(
  defineProps<{
    options?: DropdownOption[]
    modelValue?: string | number | null
    placeholder?: string
    text?: string
    label?: string
    size?: 'sm' | 'md' | 'lg'
    variant?: 'outline' | 'soft' | 'ghost'
    block?: boolean
    disabled?: boolean
    align?: 'start' | 'end' | 'center'
    teleport?: boolean
    maxHeight?: number
    modelModifiers?: { number?: boolean }
  }>(),
  {
    options: () => [],
    placeholder: 'انتخاب کنید',
    size: 'md',
    variant: 'outline',
    block: false,
    disabled: false,
    align: 'start',
    teleport: true,
    maxHeight: 320,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | number | null | undefined]
  change: [value: string | number | null | undefined]
  select: [option: DropdownOption]
}>()

const uid = useId()
const attrs = useAttrs()

const triggerId = computed(() => (attrs.id as string | undefined) ?? `dropdown-${uid}`)
const panelId = computed(() => `${triggerId.value}-panel`)

const rootAttrs = computed(() => {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class' || key === 'required' || key === 'name') continue
    out[key] = value
  }
  return out
})

const triggerRef = ref<HTMLButtonElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const activeIndex = ref(-1)
const panelStyle = ref<Record<string, string>>({})

const selectedOption = computed(() => props.options.find(option => option.value === props.modelValue))
const triggerLabel = computed(() => props.text ?? selectedOption.value?.label ?? props.placeholder)

const sizeClasses: Record<string, string> = {
  sm: 'h-9 px-3 text-xs',
  md: 'h-10 px-3.5 text-sm',
  lg: 'h-12 px-4 text-sm',
}

const variantClasses: Record<string, string> = {
  outline:
    'border-[var(--color-border-subtle)] bg-white hover:border-[var(--color-brand-red)]',
  soft: 'border-transparent bg-[var(--color-surface-soft)] hover:bg-[var(--color-surface-warm)]',
  ghost: 'border-transparent bg-transparent hover:bg-[var(--color-surface-warm)]',
}

const triggerClass = computed(() =>
  cn(
    'inline-flex items-center justify-between gap-2 rounded-xl border font-semibold text-[var(--color-text-primary)]',
    'transition-[border-color,background-color,transform] duration-200 ease-[var(--ease-out)]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]',
    'active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60',
    sizeClasses[props.size],
    variantClasses[props.variant],
    props.block && 'w-full',
    attrs.class as ClassValue,
  ),
)

const panelClass = computed(() =>
  cn(
    'dropdown-panel overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border border-[var(--color-border-subtle)]',
    'bg-white shadow-[var(--shadow-dropdown)] outline-none',
    !shouldTeleport.value && 'absolute top-[calc(100%+0.5rem)] start-0 z-50 min-w-full',
  ),
)

function optionClass(option: DropdownOption, index: number) {
  return cn(
    'flex w-full items-center gap-2 border-b border-[var(--color-border-subtle)] px-3.5 py-2.5 text-start text-sm',
    'font-medium text-[var(--color-text-primary)] no-underline transition-colors duration-150 last:border-b-0',
    index === activeIndex.value && 'bg-[var(--color-surface-warm)]',
    option.value === props.modelValue && 'font-bold text-[var(--color-brand-red)]',
    option.disabled && 'pointer-events-none opacity-45',
  )
}

const staggerStyle = (index: number) => ({ '--i': String(Math.min(index, 8)) })

// A body-teleported panel is painted below an open native <dialog> (top layer),
// so keep panels mounted in place when the trigger lives inside a dialog.
const shouldTeleport = ref(props.teleport)

function seedPanelStyle() {
  const trigger = triggerRef.value
  if (!trigger || typeof window === 'undefined') return
  if (!shouldTeleport.value) {
    panelStyle.value = { visibility: 'hidden' }
    return
  }
  const rect = trigger.getBoundingClientRect()
  panelStyle.value = {
    position: 'fixed',
    top: '0px',
    left: '0px',
    minWidth: `${rect.width}px`,
    maxWidth: `${window.innerWidth - 24}px`,
    visibility: 'hidden',
    zIndex: '70',
  }
}

function updatePosition() {
  if (!isOpen.value || typeof window === 'undefined') return
  const trigger = triggerRef.value
  if (!trigger) return

  const rect = trigger.getBoundingClientRect()
  const panel = panelRef.value
  const margin = 12
  const vw = window.innerWidth
  const vh = window.innerHeight
  const panelWidth = panel?.offsetWidth || rect.width
  const panelHeight = panel?.offsetHeight || 0

  if (!shouldTeleport.value) {
    const shell = trigger.closest('dialog')?.getBoundingClientRect()
    const ceiling = (shell ? shell.top : 0) + margin
    const floor = (shell ? shell.bottom : vh) - margin
    const spaceBelow = floor - rect.bottom - 8
    const spaceAbove = rect.top - ceiling - 8
    const openAbove = panelHeight > spaceBelow && spaceAbove > spaceBelow
    panelStyle.value = openAbove
      ? {
          top: 'auto',
          bottom: 'calc(100% + 0.5rem)',
          maxHeight: `${Math.max(120, Math.min(props.maxHeight, spaceAbove))}px`,
        }
      : {
          top: 'calc(100% + 0.5rem)',
          bottom: 'auto',
          maxHeight: `${Math.max(120, Math.min(props.maxHeight, spaceBelow))}px`,
        }
    return
  }

  const rtl = getComputedStyle(trigger).direction === 'rtl'

  let left: number
  if (props.align === 'center') {
    left = rect.left + rect.width / 2 - panelWidth / 2
  } else if ((props.align === 'start') !== rtl) {
    left = rect.left
  } else {
    left = rect.right - panelWidth
  }
  left = Math.max(margin, Math.min(left, vw - panelWidth - margin))

  const spaceBelow = vh - rect.bottom - margin
  const openAbove = panelHeight + margin > spaceBelow && rect.top > spaceBelow
  const available = openAbove ? rect.top - margin - 8 : spaceBelow

  const originX =
    props.align === 'start' ? (rtl ? 'right' : 'left') : props.align === 'end' ? (rtl ? 'left' : 'right') : 'center'

  panelStyle.value = {
    position: 'fixed',
    top: openAbove ? `${Math.max(margin, rect.top - panelHeight - 8)}px` : `${rect.bottom + 8}px`,
    left: `${left}px`,
    minWidth: `${Math.min(rect.width, vw - margin * 2)}px`,
    maxWidth: `${vw - margin * 2}px`,
    maxHeight: `${Math.max(120, Math.min(props.maxHeight, available))}px`,
    transformOrigin: `${openAbove ? 'bottom' : 'top'} ${originX}`,
    zIndex: '70',
  }
}

function firstEnabled(from: number, step: number) {
  const total = props.options.length
  if (!total) return -1
  let index = from
  for (let i = 0; i < total; i += 1) {
    if (index < 0) index = total - 1
    if (index >= total) index = 0
    if (!props.options[index]?.disabled) return index
    index += step
  }
  return -1
}

async function open() {
  if (props.disabled || isOpen.value) return
  shouldTeleport.value = props.teleport && !triggerRef.value?.closest('dialog')
  seedPanelStyle()
  const selectedIndex = props.options.findIndex(option => option.value === props.modelValue && !option.disabled)
  isOpen.value = true
  activeIndex.value = selectedIndex >= 0 ? selectedIndex : firstEnabled(0, 1)
  await nextTick()
  updatePosition()
  panelRef.value?.focus({ preventScroll: true })
}

function close(returnFocus = true) {
  if (!isOpen.value) return
  isOpen.value = false
  activeIndex.value = -1
  if (returnFocus) triggerRef.value?.focus({ preventScroll: true })
}

function toggle() {
  if (isOpen.value) close()
  else void open()
}

function choose(option: DropdownOption, index: number) {
  if (option.disabled) return
  activeIndex.value = index
  const raw = option.value
  const next =
    props.modelModifiers?.number && raw !== null && raw !== undefined && raw !== '' ? Number(raw) : raw
  const changed = next !== props.modelValue
  emit('update:modelValue', next)
  if (changed) emit('change', next)
  emit('select', option)
  close()
}

function onPanelKeydown(event: KeyboardEvent) {
  const total = props.options.length
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.key === 'Tab') {
    close(false)
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!total) return
    activeIndex.value = firstEnabled(activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1), event.key === 'ArrowDown' ? 1 : -1)
    return
  }
  if (event.key === 'Home') {
    event.preventDefault()
    activeIndex.value = firstEnabled(0, 1)
    return
  }
  if (event.key === 'End') {
    event.preventDefault()
    activeIndex.value = firstEnabled(total - 1, -1)
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    const option = props.options[activeIndex.value]
    if (option) choose(option, activeIndex.value)
  }
}

function onDocumentPointerDown(event: MouseEvent) {
  if (!isOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (triggerRef.value?.contains(target) || panelRef.value?.contains(target)) return
  close(false)
}

function onDocumentKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isOpen.value) close()
}

watch(activeIndex, async () => {
  await nextTick()
  panelRef.value?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
})

watch(
  () => props.disabled,
  (value) => {
    if (value) close(false)
  },
)

onMounted(() => {
  document.addEventListener('mousedown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeyDown)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeyDown)
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('scroll', updatePosition, true)
})
</script>

<template>
  <div class="relative" :class="block && 'w-full'">
    <button
      :id="triggerId"
      ref="triggerRef"
      v-bind="rootAttrs"
      type="button"
      :class="triggerClass"
      :disabled="disabled"
      :aria-label="label"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      :aria-controls="panelId"
      @click="toggle"
      @keydown.down.prevent="open()"
      @keydown.up.prevent="open()"
    >
      <span class="min-w-0 truncate">{{ triggerLabel }}</span>
      <ChevronDown
        :size="size === 'sm' ? 16 : 18"
        :stroke-width="2"
        aria-hidden="true"
        class="shrink-0 transition-transform duration-200 ease-[var(--ease-out)]"
        :class="isOpen && 'rotate-180'"
      />
    </button>

    <Teleport to="body" :disabled="!shouldTeleport">
      <Transition name="t-pop">
        <div
          v-if="isOpen"
          :id="panelId"
          ref="panelRef"
          role="listbox"
          tabindex="-1"
          :aria-label="label"
          :aria-activedescendant="activeIndex >= 0 ? `${panelId}-opt-${activeIndex}` : undefined"
          :style="panelStyle"
          :class="panelClass"
          @keydown="onPanelKeydown"
        >
          <div class="dropdown-stagger" role="presentation">
            <component
              :is="option.href ? 'a' : 'button'"
              v-for="(option, index) in options"
              :id="`${panelId}-opt-${index}`"
              :key="`${option.value ?? 'null'}-${index}`"
              :type="option.href ? undefined : 'button'"
              :href="option.href"
              role="option"
              :aria-selected="option.value === modelValue"
              :data-active="index === activeIndex"
              :style="staggerStyle(index)"
              :class="optionClass(option, index)"
              @click="choose(option, index)"
              @mouseenter="activeIndex = index"
            >
              <span class="min-w-0 flex-1 truncate text-start">{{ option.label }}</span>
              <span
                v-if="option.description"
                class="shrink-0 text-[11px] font-normal text-[var(--color-text-muted)]"
              >
                {{ option.description }}
              </span>
            </component>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
