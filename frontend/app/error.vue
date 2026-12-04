<script setup lang="ts">
import { computed } from 'vue'
import type { NuxtError } from '#app'
import { Compass, Sparkles } from 'lucide-vue-next'
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import NotFoundScene from '~/components/NotFoundScene.vue'
import { usePersian } from '~/composables/usePersian'

const props = defineProps<{ error: NuxtError }>()

const { toPersianDigits } = usePersian()

const isNotFound = computed(() => props.error?.statusCode === 404)
const errorPath = computed(() => {
  const data = props.error?.data as { path?: string } | undefined
  return data?.path ?? ''
})
const statusCode = computed(() => toPersianDigits(props.error?.statusCode ?? 500))

const retry = () => {
  clearError({ redirect: '/' })
}

useHead({
  title: computed(() =>
    isNotFound.value ? 'صفحه پیدا نشد | پیتزا پابلو' : 'خطایی رخ داد | پیتزا پابلو'
  ),
  meta: [{ name: 'robots', content: 'noindex' }],
})
</script>

<template>
  <div class="flex min-h-screen flex-col bg-[#0B0B0B] text-white">
    <header class="relative z-10">
      <div
        class="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6 lg:px-8"
      >
        <NuxtLink to="/" class="flex items-center gap-3">
          <span
            class="flex h-11 w-11 items-center justify-center rounded-full bg-[#C81E1E]"
          >
            <img
              src="/svg/chef.svg"
              alt=""
              width="24"
              height="24"
              class="h-6 w-6 brightness-0 invert"
            />
          </span>
          <span>
            <span class="block text-lg font-bold leading-tight text-white">پیتزا پابلو</span>
            <span class="block text-[11px] text-[#F59E0B]">طعم اصیل و ارگانیک</span>
          </span>
        </NuxtLink>

        <NuxtLink
          to="/menu"
          class="touch-target hidden items-center rounded-full border border-white/15 px-5 py-2 text-xs font-bold text-white/85 transition-colors hover:bg-white/10 sm:inline-flex"
        >
          منوی غذا
        </NuxtLink>
      </div>
    </header>

    <main class="flex-1">
      <NotFoundScene v-if="isNotFound" :path="errorPath" />

      <section
        v-else
        class="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center"
        aria-labelledby="error-heading"
      >
        <span
          class="inline-flex items-center gap-2 rounded-full border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-4 py-1.5 text-[11px] font-bold text-[#FDE68A]"
        >
          <Sparkles :size="14" aria-hidden="true" />
          <span>خطای {{ statusCode }}</span>
        </span>

        <h1 id="error-heading" class="mt-6 text-2xl font-extrabold tracking-tight sm:text-3xl">
          یه اتفاق عجیب توی آشپزخونه افتاد
        </h1>
        <p class="mt-3 max-w-md text-sm leading-8 text-white/65">
          موقع آماده‌کردن این صفحه یه چیزی سر جاش نبود. یه بار دیگه امتحان کن؛ اگه باز هم تکرار شد،
          چند دقیقه‌ی دیگه سر بزن.
        </p>

        <div
          class="mt-8 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center"
        >
          <GooeyButton variant="gold" size="lg" aria-label="تلاش دوباره" @click="retry">
            <span class="inline-flex items-center gap-2">
              <Compass :size="17" aria-hidden="true" />
              <span>تلاش دوباره</span>
            </span>
          </GooeyButton>
          <ArrowFillButton to="/" size="lg" btn-text="برگرد به آشپزخونه" />
        </div>
      </section>
    </main>

    <footer class="border-t border-white/10 py-6 text-center text-xs text-white/40">
      پیتزا پابلو · دست‌پخت اصیل با مواد اولیه تازه
    </footer>
  </div>
</template>
