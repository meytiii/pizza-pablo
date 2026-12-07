<script setup lang="ts">
import { computed, useId } from 'vue'

type GooeyLoaderSize = 'xs' | 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    size?: GooeyLoaderSize
    dark?: boolean
    label?: string
  }>(),
  {
    size: 'md',
    dark: false,
    label: 'در حال بارگذاری',
  }
)

const filterId = `gooey-loader-${useId()}`

const sizeMetrics: Record<GooeyLoaderSize, { dot: number; blur: number }> = {
  xs: { dot: 7, blur: 1.05 },
  sm: { dot: 10, blur: 1.5 },
  md: { dot: 14, blur: 2.1 },
  lg: { dot: 20, blur: 3 },
}

const metrics = computed(() => sizeMetrics[props.size])

const style = computed(() => ({
  '--gooey-dot-size': `${metrics.value.dot}px`,
  '--gooey-dot-color': props.dark ? '#FFFFFF' : 'var(--color-brand-red)',
}))
</script>

<template>
  <div role="status" :aria-label="label" class="gooey-loader-root" :style="style">
    <svg class="pointer-events-none absolute h-0 w-0" aria-hidden="true">
      <defs>
        <filter :id="filterId" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" :stdDeviation="metrics.blur" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
            result="gooey"
          />
          <feBlend in="SourceGraphic" in2="gooey" />
        </filter>
      </defs>
    </svg>

    <span aria-hidden="true" class="gooey-blobs" :style="{ filter: `url(#${filterId})` }">
      <span v-for="index in 3" :key="index" class="gooey-blob" :style="{ '--i': String(index - 1) }" />
    </span>
  </div>
</template>

<style scoped>
.gooey-loader-root {
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
  font-size: var(--gooey-dot-size);
}

.gooey-blobs {
  display: flex;
  gap: 0.2em;
  padding-inline: 0.75em;
}

.gooey-blob {
  width: 1em;
  height: 1em;
  border-radius: 50%;
  background-color: var(--gooey-dot-color);
  animation: gooey-blob 1.5s ease-in-out infinite;
  animation-delay: calc(var(--i) * 0.2s);
}

@keyframes gooey-blob {
  0%,
  100% {
    transform: translateX(0) scale(1);
  }

  25% {
    transform: translateX(0.75em) scale(1.2);
  }

  50% {
    transform: translateX(0) scale(1);
  }

  75% {
    transform: translateX(-0.75em) scale(1.2);
  }
}

@media (prefers-reduced-motion: reduce) {
  .gooey-blob {
    animation: none;
  }
}
</style>
