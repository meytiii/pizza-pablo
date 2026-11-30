<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'
</script>

<template>
  <div class="space-y-5" aria-busy="true" aria-label="در حال بارگذاری جزئیات سفارش">
    <div class="rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 shadow-[var(--shadow-sm)] space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <SkeletonBlock variant="text" class="h-6 w-40" />
        <SkeletonBlock variant="pill" class="h-7 w-24" />
      </div>
      <div class="grid grid-cols-4 gap-2 pt-2">
        <SkeletonBlock v-for="n in 4" :key="n" variant="pill" class="h-2.5 w-full" />
      </div>
    </div>

    <div class="rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 shadow-[var(--shadow-sm)] space-y-3">
      <SkeletonBlock variant="text" class="h-5 w-32" />
      <div
        v-for="n in 3"
        :key="n"
        class="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-3 last:border-b-0 last:pb-0"
      >
        <div class="space-y-1.5">
          <SkeletonBlock variant="text" class="h-4 w-36" />
          <SkeletonBlock variant="text" class="h-3 w-20" />
        </div>
        <SkeletonBlock variant="text" class="h-4 w-24" />
      </div>
    </div>
  </div>
</template>
