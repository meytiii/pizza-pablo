<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { ArrowRight } from 'lucide-vue-next'
import { NuxtLink } from '#components'

interface Props {
  btnText?: string
  to?: string
  href?: string
  type?: 'button' | 'submit' | 'reset'
  size?: 'xs' | 'sm' | 'md' | 'lg'
  disabled?: boolean
  block?: boolean
  bgColor?: string
  textColor?: string
  borderColor?: string
  fillBgColor?: string
  fillTextColor?: string
  hoverFillBgColor?: string
  hoverFillTextColor?: string
  arrowColor?: string
  hoverArrowColor?: string
  animationDuration?: number
}

const props = withDefaults(defineProps<Props>(), {
  btnText: '',
  to: undefined,
  href: undefined,
  type: 'button',
  size: 'md',
  disabled: false,
  block: false,
  bgColor: 'var(--color-brand-red)',
  textColor: 'var(--color-text-inverse)',
  borderColor: undefined,
  fillBgColor: 'var(--color-surface-white)',
  fillTextColor: 'var(--color-brand-red)',
  hoverFillBgColor: 'var(--color-surface-white)',
  hoverFillTextColor: 'var(--color-brand-red)',
  arrowColor: undefined,
  hoverArrowColor: undefined,
  animationDuration: 450,
})

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
}>()

const isPressed = ref(false)
let releaseTimeout: ReturnType<typeof setTimeout> | null = null

const tag = computed(() => {
  if (props.to) return NuxtLink
  if (props.href) return 'a'
  return 'button'
})

const styleVars = computed(() => ({
  '--af-duration': `${props.animationDuration}ms`,
  '--af-bg': props.bgColor,
  '--af-border': props.borderColor ?? props.bgColor,
  '--af-text': props.textColor,
  '--af-fill-bg': props.fillBgColor,
  '--af-fill-text': props.fillTextColor,
  '--af-fill-bg-hover': props.hoverFillBgColor,
  '--af-fill-text-hover': props.hoverFillTextColor,
  '--af-arrow': props.arrowColor ?? props.fillTextColor,
  '--af-arrow-hover': props.hoverArrowColor ?? props.hoverFillTextColor,
}))

function onClick(event: MouseEvent) {
  if (props.disabled) {
    event.preventDefault()
    return
  }
  emit('click', event)
}

function onPointerDown(event: PointerEvent) {
  if (props.disabled || event.pointerType === 'mouse') return

  if (releaseTimeout) {
    clearTimeout(releaseTimeout)
    releaseTimeout = null
  }
  isPressed.value = true
}

function onPointerUp(event: PointerEvent) {
  if (event.pointerType === 'mouse') return
  scheduleRelease()
}

function scheduleRelease() {
  if (releaseTimeout) clearTimeout(releaseTimeout)
  releaseTimeout = setTimeout(() => {
    isPressed.value = false
    releaseTimeout = null
  }, props.animationDuration)
}

onBeforeUnmount(() => {
  if (releaseTimeout) clearTimeout(releaseTimeout)
})
</script>

<template>
  <component
    :is="tag"
    :to="to"
    :href="href"
    :type="tag === 'button' ? type : undefined"
    :disabled="tag === 'button' ? disabled : undefined"
    :aria-disabled="disabled || undefined"
    :data-pressed="isPressed ? 'true' : 'false'"
    :class="[
      'arrow-fill',
      `arrow-fill--${size}`,
      { 'arrow-fill--block': block, 'arrow-fill--disabled': disabled },
    ]"
    :style="styleVars"
    @click="onClick"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <span class="arrow-fill__label">
      <slot>{{ btnText }}</slot>
    </span>

    <span class="arrow-fill__fill" aria-hidden="true" />

    <span class="arrow-fill__overlay" aria-hidden="true">
      <span class="arrow-fill__label">
        <slot>{{ btnText }}</slot>
      </span>
    </span>

    <span class="arrow-fill__icon" aria-hidden="true">
      <span class="arrow-fill__arrow arrow-fill__arrow--in">
        <ArrowRight :size="18" :stroke-width="1.8" />
      </span>
      <span class="arrow-fill__arrow arrow-fill__arrow--out">
        <ArrowRight :size="18" :stroke-width="1.8" />
      </span>
    </span>
  </component>
</template>

<style scoped>
.arrow-fill {
  --af-duration: 450ms;
  --af-ease: cubic-bezier(0.785, 0.135, 0.15, 0.86);
  --af-h: 3.25rem;
  --af-px: 1.5rem;
  --af-font: 0.9375rem;
  --af-circle: 2.5rem;
  --af-gap: 0.375rem;
  --af-inset-y: calc((100% - var(--af-circle)) / 2);
  --af-clip-left: var(--af-gap);
  --af-clip-right: calc(100% - var(--af-gap) - var(--af-circle));

  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--af-h);
  max-width: 100%;
  overflow: hidden;
  border: 1px solid var(--af-border);
  border-radius: 9999px;
  background-color: var(--af-bg);
  color: var(--af-text);
  font-family: inherit;
  font-size: var(--af-font);
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  padding-inline-start: var(--af-px);
  padding-inline-end: calc(var(--af-circle) + var(--af-gap) + var(--af-px));
  transition: transform 180ms var(--ease-out);
}

.arrow-fill:dir(ltr) {
  --af-clip-left: calc(100% - var(--af-gap) - var(--af-circle));
  --af-clip-right: var(--af-gap);
}

.arrow-fill--xs {
  --af-h: 2rem;
  --af-px: 0.875rem;
  --af-font: 0.6875rem;
  --af-circle: 1.5rem;
  --af-gap: 0.1875rem;
}

.arrow-fill--sm {
  --af-h: 2.75rem;
  --af-px: 1.125rem;
  --af-font: 0.75rem;
  --af-circle: 2rem;
  --af-gap: 0.25rem;
}

.arrow-fill--md {
  --af-h: 3.25rem;
  --af-px: 1.5rem;
  --af-font: 0.9375rem;
  --af-circle: 2.5rem;
  --af-gap: 0.375rem;
}

.arrow-fill--lg {
  --af-h: 3.5rem;
  --af-px: 2rem;
  --af-font: 1rem;
  --af-circle: 2.75rem;
  --af-gap: 0.375rem;
}

.arrow-fill--block {
  width: 100%;
}

.arrow-fill--disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}

.arrow-fill:active {
  transform: scale(0.98);
  transition-duration: 90ms;
}

.arrow-fill:focus-visible {
  outline: 2px solid var(--color-border-focus);
  outline-offset: 2px;
}

.arrow-fill__label {
  position: relative;
  z-index: 1;
  padding-bottom: 1px;
}

.arrow-fill__fill {
  position: absolute;
  z-index: 2;
  border-radius: 9999px;
  background-color: var(--af-fill-bg);
  inset: var(--af-inset-y) var(--af-clip-right) var(--af-inset-y) var(--af-clip-left);
  transition:
    inset var(--af-duration) var(--af-ease),
    background-color var(--af-duration) var(--af-ease);
  pointer-events: none;
}

.arrow-fill__overlay {
  position: absolute;
  z-index: 2;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--af-fill-text);
  clip-path: inset(var(--af-inset-y) var(--af-clip-right) var(--af-inset-y) var(--af-clip-left));
  transition:
    clip-path var(--af-duration) var(--af-ease),
    color var(--af-duration) var(--af-ease);
  pointer-events: none;
  padding-inline-start: var(--af-px);
  padding-inline-end: calc(var(--af-circle) + var(--af-gap) + var(--af-px));
}

.arrow-fill__icon {
  position: absolute;
  z-index: 3;
  inset-inline-end: var(--af-gap);
  top: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--af-circle);
  height: var(--af-circle);
  overflow: hidden;
  border-radius: 9999px;
  background-color: var(--af-fill-bg);
  color: var(--af-arrow);
  transform: translateY(-50%) scaleX(-1);
  transition:
    background-color var(--af-duration) var(--af-ease),
    color var(--af-duration) var(--af-ease);
  pointer-events: none;
}

.arrow-fill:dir(ltr) .arrow-fill__icon {
  transform: translateY(-50%);
}

.arrow-fill__arrow {
  position: absolute;
  top: 50%;
  left: 50%;
  display: inline-flex;
  transition: transform var(--af-duration) var(--af-ease);
}

.arrow-fill__arrow svg {
  width: calc(var(--af-circle) * 0.45);
  height: calc(var(--af-circle) * 0.45);
}

.arrow-fill__arrow--in {
  transform: translate(-170%, -50%) scale(0);
}

.arrow-fill__arrow--out {
  transform: translate(-50%, -50%) scale(1);
}

@media (hover: hover) and (pointer: fine) {
  .arrow-fill:hover .arrow-fill__fill {
    inset: 0;
    background-color: var(--af-fill-bg-hover);
  }

  .arrow-fill:hover .arrow-fill__overlay {
    clip-path: inset(0 0 0 0);
    color: var(--af-fill-text-hover);
  }

  .arrow-fill:hover .arrow-fill__icon {
    background-color: var(--af-fill-bg-hover);
    color: var(--af-arrow-hover);
  }

  .arrow-fill:hover .arrow-fill__arrow--in {
    transform: translate(-50%, -50%) scale(1);
  }

  .arrow-fill:hover .arrow-fill__arrow--out {
    transform: translate(70%, -50%) scale(0);
  }
}

.arrow-fill[data-pressed='true'] .arrow-fill__fill {
  inset: 0;
  background-color: var(--af-fill-bg-hover);
}

.arrow-fill[data-pressed='true'] .arrow-fill__overlay {
  clip-path: inset(0 0 0 0);
  color: var(--af-fill-text-hover);
}

.arrow-fill[data-pressed='true'] .arrow-fill__icon {
  background-color: var(--af-fill-bg-hover);
  color: var(--af-arrow-hover);
}

.arrow-fill[data-pressed='true'] .arrow-fill__arrow--in {
  transform: translate(-50%, -50%) scale(1);
}

.arrow-fill[data-pressed='true'] .arrow-fill__arrow--out {
  transform: translate(70%, -50%) scale(0);
}

@media (prefers-reduced-motion: reduce) {
  .arrow-fill,
  .arrow-fill * {
    transition: none !important;
  }
}
</style>
