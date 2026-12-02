<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'

withDefaults(
  defineProps<{
    count?: number
  }>(),
  {
    count: 3,
  }
)
</script>

<template>
  <div class="space-y-3" aria-busy="true" aria-label="در حال بارگذاری سفارش‌ها">
    <div
      v-for="n in count"
      :key="n"
      aria-hidden="true"
      class="flex min-h-[7.5rem] items-center justify-center rounded-2xl border border-[var(--color-border-subtle)] bg-white p-4 shadow-[var(--shadow-sm)] sm:p-5"
    >
      <GooeyLoader size="sm" />
    </div>
  </div>
</template>
