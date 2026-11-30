<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

withDefaults(
  defineProps<{
    count?: number
  }>(),
  {
    count: 5,
  }
)
</script>

<template>
  <div
    class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5"
    aria-busy="true"
    aria-label="در حال بارگذاری دسته‌بندی‌ها"
  >
    <div
      v-for="n in count"
      :key="n"
      aria-hidden="true"
      class="flex items-center gap-2.5 sm:gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/70 px-3 py-2.5 sm:px-4"
    >
      <SkeletonBlock variant="rect" class="h-10 w-10 shrink-0 rounded-xl" />
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <SkeletonBlock variant="text" class="h-3.5 w-20" />
        <SkeletonBlock variant="text" class="h-2.5 w-12" />
      </div>
    </div>
  </div>
</template>
