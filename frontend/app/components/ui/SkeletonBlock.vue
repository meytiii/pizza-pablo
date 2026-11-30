<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'rect' | 'circle' | 'text' | 'pill'
    dark?: boolean
    animated?: boolean
  }>(),
  {
    variant: 'rect',
    dark: false,
    animated: true,
  }
)

const variantClass = computed(() => {
  if (props.variant === 'circle') return 'rounded-full'
  if (props.variant === 'pill') return 'rounded-full'
  if (props.variant === 'text') return 'rounded-md h-3.5'
  return 'rounded-xl'
})
</script>

<template>
  <div
    aria-hidden="true"
    class="block"
    :class="[
      variantClass,
      animated ? 'skeleton-shimmer' : 'bg-[var(--color-surface-soft)]',
      dark ? 'skeleton-shimmer--dark' : '',
    ]"
  />
</template>
