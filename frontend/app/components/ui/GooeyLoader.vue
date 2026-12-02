<script setup lang="ts">
import { computed, useId } from 'vue'

type GooeyLoaderSize = 'xs' | 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    size?: GooeyLoaderSize
    dark?: boolean
    primaryColor?: string
    secondaryColor?: string
    borderColor?: string
    label?: string
  }>(),
  {
    size: 'md',
    dark: false,
    label: 'در حال بارگذاری',
  }
)

const filterId = `gooey-loader-${useId()}`

const sizeMetrics: Record<GooeyLoaderSize, { font: number; blur: number }> = {
  xs: { font: 7, blur: 4.5 },
  sm: { font: 10, blur: 6 },
  md: { font: 13, blur: 8 },
  lg: { font: 17, blur: 10.5 },
}

const metrics = computed(() => sizeMetrics[props.size])

const style = computed(() => ({
  '--gooey-primary-color': props.primaryColor ?? 'var(--color-brand-red)',
  '--gooey-secondary-color':
    props.secondaryColor ?? (props.dark ? 'var(--color-accent-orange)' : 'var(--color-brand-red-light)'),
  '--gooey-border-color':
    props.borderColor ?? (props.dark ? 'rgba(255, 255, 255, 0.16)' : 'var(--color-border-subtle)'),
  fontSize: `${metrics.value.font}px`,
}))
</script>

<template>
  <div role="status" :aria-label="label" class="gooey-loader-root" :style="style">
    <svg class="pointer-events-none absolute h-0 w-0" aria-hidden="true">
      <defs>
        <filter :id="filterId">
          <feGaussianBlur in="SourceGraphic" :stdDeviation="metrics.blur" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 48 -7"
            result="goo"
          />
          <feComposite in="SourceGraphic" in2="goo" operator="atop" />
        </filter>
      </defs>
    </svg>

    <span aria-hidden="true" class="gooey-loader" :style="{ filter: `url(#${filterId})` }" />
  </div>
</template>

<style scoped>
.gooey-loader-root {
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
}

.gooey-loader {
  position: relative;
  display: block;
  width: 12em;
  height: 3em;
  overflow: hidden;
  border-bottom: 0.55em solid var(--gooey-border-color);
}

.gooey-loader::before,
.gooey-loader::after {
  content: '';
  position: absolute;
  border-radius: 50%;
  will-change: transform;
}

.gooey-loader::before {
  width: 22em;
  height: 18em;
  background-color: var(--gooey-primary-color);
  inset-inline-start: -2em;
  bottom: -18em;
  animation: gooey-loader-primary 2s linear infinite;
}

.gooey-loader::after {
  width: 16em;
  height: 12em;
  background-color: var(--gooey-secondary-color);
  inset-inline-start: -4em;
  bottom: -12em;
  animation: gooey-loader-secondary 2s linear 0.75s infinite backwards;
}

@keyframes gooey-loader-primary {
  from {
    transform: translateX(10em) rotate(30deg);
  }

  to {
    transform: translateX(-7em) rotate(210deg);
  }
}

@keyframes gooey-loader-secondary {
  from {
    transform: translateX(8em) rotate(30deg);
  }

  to {
    transform: translateX(-8em) rotate(210deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .gooey-loader::before {
    animation: none;
    transform: translateX(2em) rotate(90deg);
  }

  .gooey-loader::after {
    animation: none;
    transform: translateX(-1em) rotate(90deg);
  }
}
</style>
