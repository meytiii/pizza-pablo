<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { Clock, MapPin, Phone, Truck } from 'lucide-vue-next'
import { useCmsStore } from '~/stores/cms'
import LazyImage from '~/components/ui/LazyImage.vue'
import BlurReveal from '~/components/ui/BlurReveal.vue'
import LazySection from '~/components/ui/LazySection.vue'
import AppBreadcrumbs from '~/components/ui/AppBreadcrumbs.vue'

const cmsStore = useCmsStore()
const { formatToman, formatTime, toPersianDigits } = usePersian()

const aboutParagraphs = computed(() => {
  const body = cmsStore.aboutUsSection?.body ?? ''
  return body
    .split(/\n+/)
    .map(p => p.trim())
    .filter(Boolean)
})

const galleryAssets = computed(() =>
  cmsStore.mediaAssets.filter(asset => asset.kind === 'gallery' && asset.url)
)

onMounted(() => {
  cmsStore.fetchAll()
})

useHead({
  title: 'درباره ما | پیتزا پابلو',
  meta: [
    {
      name: 'description',
      content: 'داستان آشپزخانه پیتزا پابلو، ساعات سرویس‌دهی، تعرفه ارسال و نشانی شعبه؛ مواد اولیه تازه و پخت روزانه نان و سس‌های دست‌ساز.',
    },
  ],
})
</script>

<template>
  <main class="min-h-screen bg-[#FAF8F5] py-12 sm:py-16">
    <div class="container mx-auto max-w-6xl space-y-12 px-4">
      <AppBreadcrumbs :items="[{ label: 'خانه', to: '/' }, { label: 'درباره ما' }]" />

      <section class="grid items-center gap-8 rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-sm sm:p-10 lg:grid-cols-12">
        <div class="space-y-5 lg:col-span-6">
          <BlurReveal
            as="h1"
            class="text-3xl font-extrabold text-[#141414] sm:text-4xl"
            :text="cmsStore.aboutUsSection?.title || 'داستان آشپزخانه پیتزا پابلو'"
          />
          <div class="space-y-4 text-base leading-8 text-[#525252]">
            <p v-for="(paragraph, idx) in aboutParagraphs" :key="idx">
              {{ paragraph }}
            </p>
            <p v-if="aboutParagraphs.length === 0">
              آشپزخانه پیتزا پابلو با تمرکز بر مواد اولیه تازه، پخت روزانه نان و سس‌های دست‌ساز آماده پذیرایی از سفارش‌های شماست.
            </p>
          </div>
          <div class="pt-2">
            <NuxtLink
              to="/menu"
              class="touch-target inline-flex items-center justify-center rounded-full bg-[#C81E1E] px-7 py-3 text-sm font-bold text-white transition-colors hover:bg-[#991B1B]"
            >
              مشاهده منوی غذاها
            </NuxtLink>
          </div>
        </div>

        <div class="lg:col-span-6">
          <div class="overflow-hidden rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] aspect-4/3">
            <LazyImage
              v-if="cmsStore.aboutUsSection?.image_url"
              :src="cmsStore.aboutUsSection.image_url"
              :alt="cmsStore.aboutUsSection.title || 'درباره پیتزا پابلو'"
              loading="eager"
              img-class="h-full w-full object-cover"
            />
            <div v-else class="flex h-full w-full items-center justify-center">
              <img src="/svg/knife_fork.svg" alt="" width="48" height="48" aria-hidden="true" class="h-12 w-12 object-contain" />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="branch-info-heading">
        <BlurReveal
          id="branch-info-heading"
          as="h2"
          class="mb-6 text-2xl font-extrabold text-[#141414]"
          text="ساعات کاری، ارسال و اطلاعات تماس"
        />
        <div v-reveal.stagger class="grid gap-5 md:grid-cols-3">
          <div class="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
            <div class="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#C81E1E]">
              <Clock class="h-5 w-5" />
            </div>
            <h3 class="text-base font-bold text-[#141414]">ساعات سرویس‌دهی</h3>
            <p class="mt-2 text-sm text-[#525252]">
              {{ cmsStore.footerSection?.working_hours_text || 'همه‌روزه از ۱۱:۰۰ تا ۲۳:۳۰' }}
            </p>
            <p v-if="cmsStore.restaurantStatus" class="mt-2 text-xs font-semibold text-[#C81E1E]">
              ساعت کاری سامانه: {{ formatTime(cmsStore.restaurantStatus.open_time) }} تا {{ formatTime(cmsStore.restaurantStatus.close_time) }}
            </p>
            <span
              class="mt-3 inline-block rounded-full px-3 py-1 text-xs font-bold"
              :class="cmsStore.isOpen ? 'bg-[#EDF7ED] text-[#1E5E22]' : 'bg-[#FEF2F2] text-[#C81E1E]'"
            >
              {{ cmsStore.isOpen ? 'هم‌اکنون در حال پذیرش سفارش' : 'در حال حاضر بسته است' }}
            </span>
          </div>

          <div class="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
            <div class="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#EA580C]">
              <Truck class="h-5 w-5" />
            </div>
            <h3 class="text-base font-bold text-[#141414]">تعرفه ارسال و زمان آماده‌سازی</h3>
            <dl class="mt-2 space-y-1.5 text-sm text-[#525252]">
              <div class="flex items-center justify-between gap-2">
                <dt>محدوده اصلی:</dt>
                <dd class="font-bold text-[#141414]">{{ formatToman(cmsStore.inZoneFee) }}</dd>
              </div>
              <div class="flex items-center justify-between gap-2">
                <dt>خارج از محدوده:</dt>
                <dd class="font-bold text-[#141414]">{{ formatToman(cmsStore.outZoneFee) }}</dd>
              </div>
              <div class="flex items-center justify-between gap-2">
                <dt>بافر آماده‌سازی:</dt>
                <dd class="font-bold text-[#141414]">
                  {{ toPersianDigits(cmsStore.restaurantStatus?.prep_time_buffer_minutes ?? 10) }} دقیقه
                </dd>
              </div>
            </dl>
          </div>

          <div class="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
            <div class="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFFBEB] text-[#B45309]">
              <MapPin class="h-5 w-5" />
            </div>
            <h3 class="text-base font-bold text-[#141414]">نشانی و تلفن</h3>
            <p class="mt-2 text-sm leading-6 text-[#525252]">
              {{ cmsStore.address }}
            </p>
            <a
              v-if="cmsStore.footerSection?.phone"
              :href="`tel:${cmsStore.footerSection.phone}`"
              dir="ltr"
              class="touch-target mt-3 inline-flex items-center gap-2 text-sm font-bold text-[#C81E1E] hover:underline"
            >
              <Phone class="h-4 w-4" />
              <span>{{ toPersianDigits(cmsStore.footerSection.phone) }}</span>
            </a>
          </div>
        </div>
      </section>

      <LazySection v-if="galleryAssets.length > 0" min-height="280px">
        <section aria-labelledby="gallery-heading">
          <BlurReveal
            id="gallery-heading"
            as="h2"
            class="mb-6 text-2xl font-extrabold text-[#141414]"
            text="نگارخانه فضا و آشپزخانه"
          />
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <figure
              v-for="(asset, idx) in galleryAssets"
              :key="`${asset.title}-${idx}`"
              class="overflow-hidden rounded-2xl border border-[#E5E5E5] bg-white shadow-sm"
            >
              <div class="aspect-4/3 w-full">
                <LazyImage
                  :src="asset.url || ''"
                  :alt="asset.alt_text || asset.title"
                  loading="lazy"
                  img-class="h-full w-full object-cover"
                />
              </div>
              <figcaption v-if="asset.title" class="px-4 py-3 text-sm font-semibold text-[#141414]">
                {{ asset.title }}
              </figcaption>
            </figure>
          </div>
        </section>
      </LazySection>
    </div>
  </main>
</template>
