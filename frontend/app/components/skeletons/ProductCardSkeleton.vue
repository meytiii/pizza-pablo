<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'

withDefaults(
  defineProps<{
    dark?: boolean
  }>(),
  {
    dark: false,
  }
)
</script>

<template>
  <article
    aria-hidden="true"
    class="flex h-full min-h-[17rem] items-center justify-center rounded-2xl border p-3 sm:p-4"
    :class="
      dark
        ? 'border-white/10 bg-white/5'
        : 'border-[var(--color-border-subtle)] bg-white shadow-[var(--shadow-sm)]'
    "
  >
    <GooeyLoader :dark="dark" size="sm" />
  </article>
</template>
