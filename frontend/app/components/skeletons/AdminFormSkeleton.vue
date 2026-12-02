<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'

withDefaults(
  defineProps<{
    sections?: number
  }>(),
  {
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
      class="flex min-h-[14rem] items-center justify-center rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-sm"
    >
      <GooeyLoader size="md" />
    </div>
  </div>
</template>
