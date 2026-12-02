<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'
</script>

<template>
  <div
    aria-hidden="true"
    class="flex min-h-[10rem] items-center justify-center rounded-3xl border border-[#E5E5E5] bg-white p-5 shadow-xs"
  >
    <GooeyLoader size="sm" />
  </div>
</template>
