<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'
</script>

<template>
  <div
    class="flex min-h-[22rem] items-center justify-center rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 shadow-[var(--shadow-sm)]"
    aria-busy="true"
    aria-label="در حال بارگذاری جزئیات سفارش"
  >
    <GooeyLoader size="lg" />
  </div>
</template>
