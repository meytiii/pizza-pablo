<script setup lang="ts">
import { computed } from 'vue'
import { useMenuStore } from '~/stores/menu'
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'
import BlurReveal from '~/components/ui/BlurReveal.vue'
import PizzaConveyor from '~/components/PizzaConveyor.vue'

const menuStore = useMenuStore()

const specials = computed(() => menuStore.specialOffers.slice(0, 10))
const isInitialLoading = computed(() => menuStore.menuLoading && !menuStore.menuLoaded)
</script>

<template>
  <section
    v-if="isInitialLoading || specials.length > 0"
    id="specials"
    class="bg-[var(--color-brand-black)] py-12 sm:py-16"
    aria-label="پیشنهادهای ویژه منو"
  >
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="mb-8 flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
        <div>
          <BlurReveal
            as="h2"
            class="text-2xl sm:text-3xl font-extrabold text-white"
            :segments="[
              { text: 'پیشنهادهای تخفیف‌دار و' },
              { text: 'ویژه', class: 'text-[var(--color-brand-red-light)]' },
            ]"
          />
          <p class="mt-2 text-xs sm:text-sm text-white/75 max-w-xl">
            انتخاب‌های منتخب منوی روز با تخفیف ویژه و آماده‌سازی تازه در آشپزخانه پیتزا پابلو.
          </p>
        </div>

        <ArrowFillButton
          size="sm"
          href="#menu"
          btn-text="مشاهده همه موارد منو"
          bg-color="var(--color-accent-yellow)"
          text-color="var(--color-brand-black)"
          fill-bg-color="var(--color-brand-black)"
          fill-text-color="var(--color-accent-yellow)"
          hover-fill-bg-color="var(--color-brand-black)"
          hover-fill-text-color="var(--color-accent-yellow)"
        />
      </div>

      <div
        v-if="isInitialLoading"
        class="skeleton-shimmer skeleton-shimmer--dark h-[22rem] w-full rounded-3xl"
        aria-busy="true"
        aria-label="در حال بارگذاری پیشنهادهای ویژه"
      />

      <PizzaConveyor v-else :items="specials" />
    </div>
  </section>
</template>
