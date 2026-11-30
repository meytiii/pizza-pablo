<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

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
    :class="
      inModal
        ? 'p-6 space-y-6'
        : 'rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 sm:p-10 shadow-[var(--shadow-md)] space-y-8'
    "
  >
    <div class="flex flex-col gap-6 sm:flex-row sm:items-start">
      <div
        class="flex shrink-0 items-center justify-center rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] p-4"
        :class="inModal ? 'h-52 w-full sm:w-52' : 'h-64 w-full sm:h-72 sm:w-72'"
      >
        <SkeletonBlock variant="circle" class="h-full w-full" />
      </div>

      <div class="flex-1 space-y-4">
        <div class="flex items-center gap-2">
          <SkeletonBlock variant="pill" class="h-6 w-24" />
          <SkeletonBlock variant="pill" class="h-6 w-20" />
        </div>

        <SkeletonBlock variant="text" class="h-7 w-2/3" />

        <div class="space-y-2">
          <SkeletonBlock variant="text" class="h-3.5 w-full" />
          <SkeletonBlock variant="text" class="h-3.5 w-5/6" />
          <SkeletonBlock variant="text" class="h-3.5 w-3/5" />
        </div>

        <div class="flex items-center justify-between rounded-2xl bg-[var(--color-surface-warm)] p-4">
          <SkeletonBlock variant="text" class="h-4 w-20" />
          <SkeletonBlock variant="text" class="h-6 w-28" />
        </div>
      </div>
    </div>

    <div class="space-y-3 border-t border-[var(--color-border-subtle)] pt-6">
      <SkeletonBlock variant="text" class="h-4 w-36" />
      <div class="grid gap-3 sm:grid-cols-2">
        <div
          v-for="n in 4"
          :key="n"
          class="flex items-center justify-between rounded-2xl border border-[var(--color-border-subtle)] p-3.5"
        >
          <div class="space-y-1.5">
            <SkeletonBlock variant="text" class="h-3.5 w-28" />
            <SkeletonBlock variant="text" class="h-3 w-16" />
          </div>
          <SkeletonBlock variant="pill" class="h-8 w-20" />
        </div>
      </div>
    </div>
  </div>
</template>
