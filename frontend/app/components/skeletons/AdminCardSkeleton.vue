<script setup lang="ts">
import SkeletonBlock from '~/components/ui/SkeletonBlock.vue'

withDefaults(
  defineProps<{
    lines?: number
    badge?: boolean
    facts?: boolean
    actions?: boolean
  }>(),
  {
    lines: 3,
    badge: false,
    facts: false,
    actions: false,
  }
)
</script>

<template>
  <div
    aria-hidden="true"
    class="space-y-4 rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-xs"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="space-y-2">
        <SkeletonBlock v-if="badge" variant="pill" class="h-5 w-24" />
        <SkeletonBlock class="h-5 w-40" />
      </div>
      <SkeletonBlock variant="pill" class="h-5 w-16" />
    </div>

    <div class="space-y-2">
      <SkeletonBlock
        v-for="n in lines"
        :key="n"
        class="h-3.5"
        :class="n === lines ? 'w-3/4' : 'w-full'"
      />
    </div>

    <div v-if="facts" class="grid grid-cols-2 gap-2 rounded-2xl bg-[#F3F1ED] p-3">
      <div v-for="n in 2" :key="n" class="space-y-1.5">
        <SkeletonBlock class="h-2.5 w-16" />
        <SkeletonBlock class="h-4 w-24" />
      </div>
    </div>

    <div v-if="actions" class="flex items-center justify-between gap-2 border-t border-[#F3F1ED] pt-3">
      <SkeletonBlock variant="pill" class="h-8 w-32" />
      <div class="flex items-center gap-1.5">
        <SkeletonBlock variant="circle" class="h-9 w-9" />
        <SkeletonBlock variant="circle" class="h-9 w-9" />
      </div>
    </div>
  </div>
</template>
