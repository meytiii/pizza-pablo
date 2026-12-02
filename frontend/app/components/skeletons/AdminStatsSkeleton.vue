<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

withDefaults(
  defineProps<{
    count?: number
  }>(),
  {
    count: 4,
  }
)
</script>

<template>
  <div
    class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    aria-busy="true"
    aria-label="در حال بارگذاری شاخص‌ها"
  >
    <div
      v-for="n in count"
      :key="n"
      aria-hidden="true"
      class="space-y-2 rounded-2xl border border-[#E5E5E5] bg-white p-4"
    >
      <SkeletonBlock class="h-3 w-24" />
      <SkeletonBlock class="h-7 w-16" />
    </div>
  </div>
</template>
