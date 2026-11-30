<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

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
      class="rounded-2xl border border-[var(--color-border-subtle)] bg-white p-4 sm:p-5 shadow-[var(--shadow-sm)] space-y-3"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <SkeletonBlock variant="pill" class="h-6 w-24" />
          <SkeletonBlock variant="text" class="h-3.5 w-28" />
        </div>
        <SkeletonBlock variant="pill" class="h-6 w-20" />
      </div>

      <div class="flex items-center justify-between gap-4 border-t border-[var(--color-border-subtle)] pt-3">
        <div class="space-y-1.5">
          <SkeletonBlock variant="text" class="h-3.5 w-40" />
          <SkeletonBlock variant="text" class="h-3 w-28" />
        </div>
        <SkeletonBlock variant="text" class="h-5 w-24" />
      </div>
    </div>
  </div>
</template>
