<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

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
    class="flex h-full flex-col justify-between rounded-2xl border p-3 sm:p-4"
    :class="
      dark
        ? 'border-white/10 bg-white/5'
        : 'border-[var(--color-border-subtle)] bg-white shadow-[var(--shadow-sm)]'
    "
  >
    <div>
      <div class="mb-3 flex items-center justify-between gap-2 min-h-6">
        <SkeletonBlock variant="pill" :dark="dark" class="h-5 w-20" />
      </div>

      <div
        class="relative mb-3.5 flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl p-2"
        :class="dark ? 'bg-white/5' : 'bg-[var(--color-surface-soft)]'"
      >
        <SkeletonBlock variant="circle" :dark="dark" class="h-full w-full" />
        <SkeletonBlock
          variant="pill"
          :dark="dark"
          class="absolute bottom-2 end-2 h-5 w-16"
        />
      </div>

      <SkeletonBlock variant="text" :dark="dark" class="h-4 w-3/4" />
      <div class="mt-2 space-y-1.5 min-h-[2.4rem]">
        <SkeletonBlock variant="text" :dark="dark" class="h-3 w-full" />
        <SkeletonBlock variant="text" :dark="dark" class="h-3 w-4/5" />
      </div>
    </div>

    <div
      class="mt-4 pt-3 border-t flex items-center justify-between gap-2"
      :class="dark ? 'border-white/10' : 'border-[var(--color-border-subtle)]'"
    >
      <div class="flex flex-col gap-1.5 min-w-0">
        <SkeletonBlock variant="text" :dark="dark" class="h-3 w-14" />
        <SkeletonBlock variant="text" :dark="dark" class="h-4 w-20" />
      </div>
      <SkeletonBlock variant="pill" :dark="dark" class="h-8 w-16 shrink-0" />
    </div>
  </article>
</template>
