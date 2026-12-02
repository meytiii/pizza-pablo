<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'

withDefaults(
  defineProps<{
    inModal?: boolean
  }>(),
  {
    inModal: false,
  }
)
</script>

<template>
  <div
    aria-busy="true"
    aria-label="در حال بارگذاری جزئیات محصول"
    class="flex min-h-[18rem] items-center justify-center"
    :class="
      inModal
        ? 'p-6'
        : 'rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 shadow-[var(--shadow-md)] sm:p-10'
    "
  >
    <GooeyLoader :size="inModal ? 'md' : 'lg'" />
  </div>
</template>
