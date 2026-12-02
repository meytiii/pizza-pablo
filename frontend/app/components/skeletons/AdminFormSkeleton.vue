<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

withDefaults(
  defineProps<{
    fields?: number
    sections?: number
  }>(),
  {
    fields: 6,
    sections: 2,
  }
)
</script>

<template>
  <div class="space-y-6" aria-busy="true" aria-label="در حال بارگذاری تنظیمات">
    <div
      v-for="s in sections"
      :key="s"
      aria-hidden="true"
      class="space-y-4 rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm"
    >
      <div class="space-y-1.5">
        <SkeletonBlock class="h-4 w-40" />
        <SkeletonBlock class="h-3 w-64 max-w-full" />
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <div v-for="n in fields" :key="n" class="space-y-1.5">
          <SkeletonBlock class="h-3 w-24" />
          <SkeletonBlock class="h-11 w-full rounded-xl" />
        </div>
      </div>
      <SkeletonBlock variant="pill" class="h-9 w-32" />
    </div>
  </div>
</template>
