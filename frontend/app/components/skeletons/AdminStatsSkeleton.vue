<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'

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
      class="flex min-h-[4.5rem] items-center justify-center rounded-2xl border border-[#E5E5E5] bg-white p-4"
    >
      <GooeyLoader size="xs" />
    </div>
  </div>
</template>
