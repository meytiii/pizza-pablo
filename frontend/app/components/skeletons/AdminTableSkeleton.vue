<script setup lang="ts">
import { computed } from 'vue'
import GooeyLoader from '~/components/ui/GooeyLoader.vue'

const props = withDefaults(
  defineProps<{
    rows?: number
    label?: string
    flush?: boolean
  }>(),
  {
    rows: 6,
    label: 'در حال بارگذاری فهرست',
    flush: false,
  }
)

const bodyStyle = computed(() => ({ minHeight: `${props.rows * 3}rem` }))
</script>

<template>
  <div
    class="rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm sm:p-6"
    :class="flush ? '!border-0 !bg-transparent !p-0 !shadow-none' : ''"
    aria-busy="true"
    :aria-label="label"
  >
    <div class="flex items-center justify-center" :style="bodyStyle">
      <GooeyLoader size="md" />
    </div>
  </div>
</template>
