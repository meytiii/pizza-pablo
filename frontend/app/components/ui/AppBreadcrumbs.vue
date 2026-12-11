<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft } from 'lucide-vue-next'

interface Crumb {
  label: string
  to?: string
}

const props = defineProps<{ items: Crumb[] }>()

const runtimeConfig = useRuntimeConfig()
const siteUrl = computed(() => String(runtimeConfig.public.siteUrl).replace(/\/+$/, ''))

useHead({
  script: computed(() => [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: props.items.map((item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.label,
          ...(item.to ? { item: `${siteUrl.value}${item.to}` } : {}),
        })),
      }),
    },
  ]),
})
</script>

<template>
  <nav aria-label="مسیر صفحه" class="w-full">
    <ol class="flex flex-wrap items-center gap-1 text-[11px] font-semibold text-[var(--color-text-muted)] sm:text-xs">
      <li v-for="(item, index) in items" :key="item.label" class="flex items-center gap-1">
        <NuxtLink
          v-if="item.to && index < items.length - 1"
          :to="item.to"
          class="inline-flex items-center rounded-full px-1.5 py-1 transition-colors duration-200 ease-[var(--ease-out)] hover:text-[var(--color-brand-red)]"
        >
          {{ item.label }}
        </NuxtLink>
        <span
          v-else
          aria-current="page"
          class="px-1.5 py-1 text-[var(--color-text-primary)]"
        >
          {{ item.label }}
        </span>
        <ChevronLeft
          v-if="index < items.length - 1"
          :size="12"
          aria-hidden="true"
          class="icon-directional shrink-0 text-[var(--color-text-muted)]/60"
        />
      </li>
    </ol>
  </nav>
</template>
