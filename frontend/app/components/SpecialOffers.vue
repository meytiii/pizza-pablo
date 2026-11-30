<script setup lang="ts">
import { computed } from 'vue'
import { ArrowLeft } from 'lucide-vue-next'
import { useMenuStore } from '~/stores/menu'
import ProductCard from '~/components/ProductCard.vue'

const menuStore = useMenuStore()

const specials = computed(() => menuStore.specialOffers.slice(0, 4))
</script>

<template>
  <section
    v-if="specials.length > 0"
    id="specials"
    class="bg-[var(--color-brand-black)] py-12 sm:py-16"
    aria-label="پیشنهادهای ویژه منو"
  >
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="mb-8 flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h2 class="text-2xl sm:text-3xl font-extrabold text-white">
            پیشنهادهای تخفیف‌دار و <span class="text-[var(--color-brand-red-light)]">ویژه</span>
          </h2>
          <p class="mt-2 text-xs sm:text-sm text-white/75 max-w-xl">
            انتخاب‌های منتخب منوی روز با تخفیف ویژه و آماده‌سازی تازه در آشپزخانه پیتزا پابلو.
          </p>
        </div>

        <a
          href="#menu"
          class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--color-accent-yellow)] hover:underline"
        >
          <span>مشاهده همه موارد منو</span>
          <ArrowLeft :size="16" aria-hidden="true" class="icon-directional" />
        </a>
      </div>

      <div class="grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-4">
        <ProductCard
          v-for="dish in specials"
          :key="dish.id"
          :product="dish"
        />
      </div>
    </div>
  </section>
</template>
