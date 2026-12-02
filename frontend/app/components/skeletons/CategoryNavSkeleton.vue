<script setup lang="ts">
import GooeyLoader from '~/components/ui/GooeyLoader.vue'
</script>

<template>
  <div
    class="flex min-h-[3.6rem] items-center justify-center rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/70"
    aria-busy="true"
    aria-label="در حال بارگذاری دسته‌بندی‌ها"
  >
    <GooeyLoader size="sm" />
  </div>
</template>
