<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Clock } from 'lucide-vue-next'
import { useCmsStore } from '~/stores/cms'
import { usePersian } from '~/composables/usePersian'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'
import TextRotate from '~/components/ui/TextRotate.vue'
import ShiningText from '~/components/ui/ShiningText.vue'

const NimbuMirchi = defineAsyncComponent(() => import('~/components/ui/NimbuMirchi.vue'))

const cmsStore = useCmsStore()
const { formatTime } = usePersian()

const heroTitle = computed(() => {
  const stored = cmsStore.heroSection?.title?.split(/[؛،|]/).at(0)?.trim()
  return stored || cmsStore.headerSection?.restaurant_name || 'پیتزا پابلو'
})
const heroPhrases = [
  'یک لقمه خاطره',
  'طعمی که کم نمی‌آره',
  'هر برش، یک قرار',
  'حرف نداره',
  'لایق تکرار',
  'بوی خونه',
  'دست‌پخت خودمونی',
]
const heroSubtitle = computed(
  () =>
    cmsStore.heroSection?.subtitle ||
    'در پیتزا پابلو، پیتزای تنوری ناپلی و برگرهای دست‌ساز با خمیر تخمیر طبیعی ۴۸ ساعته، پنیر تازه و سس‌های روز بدون مواد افزودنی آماده می‌شوند.'
)
const ctaText = computed(() => cmsStore.heroSection?.cta_text || 'مشاهده منو')
const ctaLink = computed(() => cmsStore.heroSection?.cta_link || '/menu')
const heroBgImage = computed(
  () => cmsStore.heroSection?.background_image_url || '/img/homepage.webp'
)

const isDesktopViewport = ref(false)
let desktopMediaQuery: MediaQueryList | null = null

const updateDesktopViewport = (event?: MediaQueryListEvent) => {
  isDesktopViewport.value = event ? event.matches : Boolean(desktopMediaQuery?.matches)
}

onMounted(() => {
  desktopMediaQuery = window.matchMedia('(min-width: 768px)')
  updateDesktopViewport()
  desktopMediaQuery.addEventListener('change', updateDesktopViewport)
})

onUnmounted(() => {
  desktopMediaQuery?.removeEventListener('change', updateDesktopViewport)
  desktopMediaQuery = null
})

useHead({
  title: 'پیتزا پابلو | رستوران و کافه غذاهای دست‌ساز',
  meta: [
    {
      name: 'description',
      content: 'پیتزای ناپلی تنوری، برگرهای دست‌ساز و سالادهای تازه با مواد اولیه روز در رستوران پیتزا پابلو',
    },
  ],
})
</script>

<template>
  <main class="w-full px-0 pt-0 pb-0">
    <section
      class="relative w-full min-h-[calc(100svh-3.5rem)] md:min-h-[calc(100svh-4rem)] overflow-hidden bg-[#141414] flex items-end lg:items-center"
      aria-label="بنر معرفی پیتزا پابلو"
    >
      <img
        :src="heroBgImage"
        alt="میز غذاهای دست‌ساز پیتزا پابلو"
        width="1920"
        height="1080"
        fetchpriority="high"
        decoding="async"
        class="hero-image-enter absolute inset-0 h-full w-full object-cover object-right lg:object-center pointer-events-none"
      />

      <div
        class="absolute inset-0 bg-[linear-gradient(to_top,#141414_0%,rgba(20,20,20,0.94)_32%,rgba(20,20,20,0.72)_50%,rgba(20,20,20,0.3)_70%,transparent_90%)] lg:hidden pointer-events-none"
        aria-hidden="true"
      />

      <div
        class="absolute inset-0 hidden lg:block bg-gradient-to-r from-[#141414]/65 via-[#141414]/15 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      <ClientOnly>
        <div
          v-if="isDesktopViewport"
          class="hidden md:block absolute inset-0 z-20 pointer-events-none"
        >
          <NimbuMirchi class="w-full h-full" />
        </div>
      </ClientOnly>

      <div
        class="relative z-10 w-full px-6 sm:px-10 lg:px-12 xl:px-16 py-10 lg:py-0 flex items-center justify-end"
      >
        <div
          class="w-full max-w-md lg:max-w-[380px] xl:max-w-[450px] text-start"
        >
          <h1 class="hero-copy-enter-1 flex flex-col items-start gap-y-2 text-3xl sm:text-4xl lg:text-5xl font-black text-white leading-[1.25] tracking-tight">
            <ShiningText
              :text="heroTitle"
              base-color="color-mix(in srgb, currentColor 84%, transparent)"
              class="text-3xl sm:text-4xl lg:text-5xl font-black text-white leading-[1.25] tracking-tight"
            />

            <TextRotate
              :texts="heroPhrases"
              split-by="words"
              stagger-from="last"
              :stagger-duration="0.05"
              :rotation-interval="2800"
              main-class="rounded-xl bg-[var(--color-brand-red)] px-2.5 pt-1 text-[0.66em] text-white shadow-[0_8px_24px_rgba(200,30,30,0.4)]"
              split-level-class="pb-[0.16em]"
              element-level-class="pb-[0.16em]"
            />
          </h1>

          <p class="hero-copy-enter-2 mt-4 text-xs sm:text-sm lg:text-base text-[#FAF8F5]/95 leading-relaxed max-w-md">
            {{ heroSubtitle }}
          </p>

          <p
            v-if="cmsStore.restaurantStatus"
            class="hero-copy-enter-3 mt-4 inline-flex items-center gap-2 text-xs font-semibold text-white/90"
          >
            <Clock :size="14" aria-hidden="true" class="text-[var(--color-accent-yellow)] shrink-0" />
            <span v-if="cmsStore.isOpen">
              پذیرش سفارش فعال تا <bdi>{{ formatTime(cmsStore.restaurantStatus.close_time) }}</bdi>
            </span>
            <span v-else>
              در حال حاضر بسته است (شروع کار <bdi>{{ formatTime(cmsStore.restaurantStatus.open_time) }}</bdi>)
            </span>
          </p>

          <div class="mt-6 sm:mt-7 flex flex-wrap items-center gap-3 pt-1">
            <ArrowFillButton
              size="lg"
              :btn-text="ctaText"
              class="hero-btn-enter-1 shadow-[0_4px_16px_rgba(200,30,30,0.32)]"
              :aria-label="ctaText"
              @click="navigateTo(ctaLink)"
            />

            <GooeyButton
              v-if="cmsStore.luckyWheelSection?.is_active !== false"
              variant="outline"
              size="lg"
              class="hero-btn-enter-2 !bg-white/15 !text-white !border-white/35 hover:!bg-white/25 hover:!border-white/60"
              aria-label="گردونه شانس غذا"
              @click="navigateTo('/lucky-wheel')"
            >
              <img
                src="/svg/lucky_wheel.svg"
                alt=""
                width="20"
                height="20"
                aria-hidden="true"
                class="h-5 w-5 shrink-0 object-contain"
              />
              <span>گردونه انتخاب غذا</span>
            </GooeyButton>
          </div>
        </div>
      </div>
    </section>
  </main>
</template>
