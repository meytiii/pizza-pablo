<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

withDefaults(
  defineProps<{
    rows?: number
    columns?: number
    label?: string
    flush?: boolean
  }>(),
  {
    rows: 6,
    columns: 4,
    label: 'در حال بارگذاری فهرست',
    flush: false,
  }
)
</script>

<template>
  <div
    class="rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm sm:p-6"
    :class="flush ? '!border-0 !bg-transparent !p-0 !shadow-none' : ''"
    aria-busy="true"
    :aria-label="label"
  >
    <div class="mb-4 flex items-center justify-between gap-3">
      <SkeletonBlock class="h-4 w-32" />
      <SkeletonBlock variant="pill" class="h-7 w-20" />
    </div>

    <div
      v-for="n in rows"
      :key="n"
      aria-hidden="true"
      class="flex items-center gap-3 border-t border-[#F3F1ED] py-3 first:border-t-0"
    >
      <SkeletonBlock variant="circle" class="h-9 w-9 shrink-0" />
      <div
        class="flex-1 gap-3"
        :style="{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }"
      >
        <SkeletonBlock
          v-for="c in columns"
          :key="c"
          class="h-3.5 w-full"
          :class="c === columns ? 'max-w-20' : ''"
        />
      </div>
      <SkeletonBlock variant="pill" class="h-7 w-16 shrink-0" />
    </div>
  </div>
</template>
