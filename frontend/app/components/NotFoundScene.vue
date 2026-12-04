<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Dices,
  MapPinOff,
  ReceiptText,
  Sparkles,
  Store,
  UtensilsCrossed,
} from 'lucide-vue-next'
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import ShiningText from '~/components/ui/ShiningText.vue'
import { usePersian } from '~/composables/usePersian'

interface Props {
  path?: string
}

const props = withDefaults(defineProps<Props>(), {
  path: '',
})

const { toPersianDigits } = usePersian()

const TOTAL_SLICES = 4
const foundSlices = ref(0)
const isBouncing = ref(false)

const allFound = computed(() => foundSlices.value >= TOTAL_SLICES)
const remaining = computed(() => TOTAL_SLICES - foundSlices.value)

const counterText = computed(() =>
  `${toPersianDigits(foundSlices.value)} از ${toPersianDigits(TOTAL_SLICES)} تکه`
)

const helperText = computed(() => {
  if (allFound.value) return 'هر چهار تکه پیدا شد! آشپزخونه منتظرته.'
  if (foundSlices.value === 0) return 'روی پیتزا بزن و چهار تکه‌ی گمشده رو پیدا کن.'
  return `${toPersianDigits(remaining.value)} تکه دیگه مونده؛ ادامه بده.`
})

const pizzaStyle = computed(() => ({
  transform: `rotate(${foundSlices.value * 9}deg) scale(${allFound.value ? 1.05 : 1})`,
}))

const escapeRoutes = [
  {
    to: '/menu',
    label: 'منوی غذا',
    hint: 'پیتزا، برگر، پاستا و بیشتر',
    icon: UtensilsCrossed,
  },
  {
    to: '/lucky-wheel',
    label: 'گردونه شانس',
    hint: 'یه چرخ بچرخون، شاید برنده شدی',
    icon: Dices,
  },
  {
    to: '/orders',
    label: 'سفارش‌های من',
    hint: 'پیگیری سفارش‌های قبلی',
    icon: ReceiptText,
  },
  {
    to: '/about',
    label: 'درباره ما',
    hint: 'آدرس، ساعات کاری و تماس',
    icon: Store,
  },
]

const stars = [
  { x: 6, y: 14, size: 2, delay: 0 },
  { x: 18, y: 34, size: 3, delay: 1.4 },
  { x: 29, y: 9, size: 2, delay: 2.6 },
  { x: 41, y: 22, size: 2, delay: 0.7 },
  { x: 56, y: 8, size: 3, delay: 3.2 },
  { x: 67, y: 30, size: 2, delay: 1.9 },
  { x: 78, y: 12, size: 2, delay: 2.2 },
  { x: 90, y: 26, size: 3, delay: 0.4 },
  { x: 12, y: 62, size: 2, delay: 3.6 },
  { x: 33, y: 78, size: 2, delay: 1.1 },
  { x: 62, y: 70, size: 2, delay: 2.9 },
  { x: 84, y: 82, size: 2, delay: 0.9 },
  { x: 94, y: 55, size: 2, delay: 2.4 },
  { x: 47, y: 46, size: 2, delay: 3.9 },
]

function collectSlice() {
  isBouncing.value = false
  requestAnimationFrame(() => {
    isBouncing.value = true
  })
  if (!allFound.value) foundSlices.value += 1
}
</script>

<template>
  <section
    class="not-found relative isolate overflow-hidden rounded-t-[28px] bg-[#0B0B0B] text-white sm:rounded-t-[44px]"
    aria-labelledby="not-found-heading"
  >
    <div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div class="nf-sky absolute inset-0" />

      <div class="nf-glow absolute start-1/2 top-[26%] h-[520px] w-[520px] -translate-x-1/2 rounded-full sm:h-[680px] sm:w-[680px]" />

      <div class="absolute inset-x-0 top-0 h-[30rem] sm:h-[36rem]">
        <span
          v-for="(star, index) in stars"
          :key="`star-${index}`"
          class="nf-star absolute rounded-full bg-[#FDE68A]"
          :style="{
            insetInlineStart: `${star.x}%`,
            insetBlockStart: `${star.y}%`,
            width: `${star.size}px`,
            height: `${star.size}px`,
            animationDelay: `${star.delay}s`,
          }"
        />

        <svg
          class="nf-drift nf-drift--a absolute start-[7%] top-[14%] h-16 w-14 opacity-80 sm:h-20 sm:w-16"
          viewBox="0 0 80 96"
          fill="none"
        >
          <path d="M8 36C8 18 22 6 40 6s32 12 32 30z" fill="#F59E0B" />
          <path d="M8 36c8 6 16 6 24 0 8 6 16 6 24 0 8 6 16 6 16 0" fill="#EA580C" opacity="0.5" />
          <path d="M22 36 34 56M58 36 46 56" stroke="#FDE68A" stroke-width="2" stroke-linecap="round" />
          <circle cx="34" cy="66" r="14" fill="#C81E1E" />
          <circle cx="29" cy="61" r="3" fill="#DC2626" />
        </svg>

        <svg
          class="nf-drift nf-drift--b absolute end-[8%] top-[20%] h-12 w-12 opacity-70 sm:h-16 sm:w-16"
          viewBox="0 0 48 48"
          fill="none"
        >
          <path d="M6 42C6 20 22 6 42 6c0 20-14 36-36 36z" fill="#2E7D32" />
          <path d="M11 37C21 29 30 20 37 11" stroke="#1B5E20" stroke-width="2" stroke-linecap="round" />
        </svg>

        <svg
          class="nf-drift nf-drift--c absolute start-[8%] top-[40%] hidden h-10 w-10 opacity-60 sm:block"
          viewBox="0 0 40 40"
          fill="none"
        >
          <rect x="6" y="10" width="22" height="20" rx="4" transform="rotate(-14 6 10)" fill="#F59E0B" />
          <circle cx="15" cy="18" r="2.5" fill="#B45309" opacity="0.6" />
          <circle cx="22" cy="24" r="2" fill="#B45309" opacity="0.6" />
        </svg>

        <svg
          class="nf-twinkle absolute end-[10%] top-[44%] hidden h-8 w-8 text-[#F59E0B] sm:block"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M12 0c.7 6.4 5.6 11.3 12 12-6.4.7-11.3 5.6-12 12-.7-6.4-5.6-11.3-12-12C6.4 11.3 11.3 6.4 12 0z" />
        </svg>
      </div>
    </div>

    <div class="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div class="flex justify-center">
        <span
          class="inline-flex items-center gap-2 rounded-full border border-[#F59E0B]/25 bg-[#F59E0B]/10 px-4 py-1.5 text-[11px] font-bold tracking-wide text-[#FDE68A] sm:text-xs"
        >
          <Sparkles :size="14" aria-hidden="true" />
          <span>خطای ۴۰۴ · سرزمین گمشده‌های پابلو</span>
        </span>
      </div>

      <div class="mt-8 flex items-center justify-center gap-1 sm:mt-10 sm:gap-4">
        <span class="nf-digit" aria-hidden="true">{{ toPersianDigits(4) }}</span>

        <button
          type="button"
          class="nf-pizza group relative shrink-0 rounded-full focus-visible:outline-offset-8"
          :class="{ 'nf-pizza--bounce': isBouncing }"
          :aria-label="
            allFound
              ? 'همه‌ی تکه‌های پیتزا پیدا شد'
              : 'زدن روی پیتزا و پیدا کردن تکه‌های گمشده'
          "
          @click="collectSlice"
          @animationend="isBouncing = false"
        >
          <span
            class="block transition-transform duration-500 ease-[var(--ease-out)] motion-reduce:transition-none"
            :style="pizzaStyle"
          >
            <svg viewBox="0 0 240 264" class="h-full w-full" aria-hidden="true">
              <defs>
                <radialGradient id="nf-cheese" cx="36%" cy="30%" r="78%">
                  <stop offset="0%" stop-color="#FCD34D" />
                  <stop offset="52%" stop-color="#F59E0B" />
                  <stop offset="100%" stop-color="#D97706" />
                </radialGradient>
                <linearGradient id="nf-crust" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#D97706" />
                  <stop offset="100%" stop-color="#92400E" />
                </linearGradient>
              </defs>

              <circle cx="120" cy="168" r="92" fill="url(#nf-crust)" />
              <circle cx="120" cy="168" r="84" fill="#B45309" opacity="0.55" />
              <circle cx="120" cy="168" r="78" fill="url(#nf-cheese)" />

              <g stroke="#B45309" stroke-width="2" opacity="0.3">
                <path d="M120 168V90M120 168h78M120 168v78M120 168H42" />
              </g>

              <g fill="#C81E1E">
                <circle cx="120" cy="110" r="13" />
                <circle cx="86" cy="148" r="11" />
                <circle cx="154" cy="148" r="11" />
                <circle cx="102" cy="218" r="10" />
                <circle cx="138" cy="218" r="10" />
              </g>
              <g fill="#991B1B" opacity="0.55">
                <circle cx="120" cy="110" r="13" />
                <circle cx="86" cy="148" r="11" />
                <circle cx="154" cy="148" r="11" />
                <circle cx="102" cy="218" r="10" />
                <circle cx="138" cy="218" r="10" />
              </g>
              <g fill="#DC2626">
                <circle cx="116" cy="106" r="4" />
                <circle cx="82" cy="144" r="3.4" />
                <circle cx="150" cy="144" r="3.4" />
                <circle cx="98" cy="214" r="3" />
                <circle cx="134" cy="214" r="3" />
              </g>

              <g fill="#2E7D32">
                <ellipse cx="152" cy="102" rx="9" ry="4.5" transform="rotate(-32 152 102)" />
                <ellipse cx="88" cy="190" rx="8" ry="4" transform="rotate(26 88 190)" />
              </g>
              <g stroke="#1B5E20" stroke-width="1.2" opacity="0.7">
                <path d="M146 106 158 98" />
                <path d="M82 187 94 193" />
              </g>

              <ellipse cx="90" cy="178" rx="9" ry="5.5" fill="#EA580C" opacity="0.35" />
              <ellipse cx="150" cy="178" rx="9" ry="5.5" fill="#EA580C" opacity="0.35" />

              <g fill="#2A1608">
                <ellipse cx="104" cy="162" rx="5.5" ry="6.5" />
                <ellipse cx="136" cy="162" rx="5.5" ry="6.5" />
              </g>
              <g fill="#FFF7ED">
                <circle cx="102" cy="159" r="1.9" />
                <circle cx="134" cy="159" r="1.9" />
              </g>
              <path
                d="M110 176c6 7 14 7 20 0"
                stroke="#2A1608"
                stroke-width="4.5"
                stroke-linecap="round"
                fill="none"
              />

              <g class="nf-wedges">
                <path
                  d="M120 168V90a78 78 0 0 1 78 78z"
                  :class="foundSlices > 0 ? 'nf-wedge nf-wedge--lit' : 'nf-wedge'"
                />
                <path
                  d="M120 168h78a78 78 0 0 1-78 78z"
                  :class="foundSlices > 1 ? 'nf-wedge nf-wedge--lit' : 'nf-wedge'"
                />
                <path
                  d="M120 168v78a78 78 0 0 1-78-78z"
                  :class="foundSlices > 2 ? 'nf-wedge nf-wedge--lit' : 'nf-wedge'"
                />
                <path
                  d="M120 168H42a78 78 0 0 1 78-78z"
                  :class="foundSlices > 3 ? 'nf-wedge nf-wedge--lit' : 'nf-wedge'"
                />
              </g>

              <g class="nf-hat">
                <path
                  d="M78 62c-12 0-19-10-13-20 4-7 13-9 20-6 2-9 11-14 20-12 6-8 18-8 24 0 9-2 18 3 20 12 7-3 16-1 20 6 6 10-1 20-13 20z"
                  fill="#FAF8F5"
                />
                <rect x="74" y="60" width="92" height="16" rx="8" fill="#C81E1E" />
              </g>
            </svg>
          </span>

          <span class="nf-pizza__ring" aria-hidden="true" />
        </button>

        <span class="nf-digit" aria-hidden="true">{{ toPersianDigits(4) }}</span>
      </div>

      <p class="nf-digit-caption mt-2 text-center text-[11px] font-medium text-white/45 sm:text-xs">
        {{ toPersianDigits(404) }} · صفحه پیدا نشد
      </p>

      <div class="mt-7 text-center sm:mt-9">
        <h1
          id="not-found-heading"
          class="text-2xl font-extrabold leading-snug tracking-tight text-white sm:text-4xl"
        >
          این صفحه توی فِر
          <ShiningText
            as="span"
            text="گم شد"
            :duration="5200"
            shine-color="#FFF7ED"
            base-color="#FCA5A5"
          />!
        </h1>
        <p class="mx-auto mt-4 max-w-xl text-sm leading-8 text-white/65 sm:text-base">
          آدرسی که زدی یا اشتباهه، یا این صفحه با یه تیکه پیتزا از پنجره پریده بیرون. ما کل آشپزخونه
          رو گشتیم؛ فقط چند تا خرده نان و بوی پنیر پیدا کردیم.
        </p>

        <div
          v-if="props.path && props.path !== '/'"
          class="mx-auto mt-4 inline-flex max-w-[85vw] items-center gap-2 rounded-full border border-dashed border-white/15 bg-white/[0.03] px-3.5 py-1.5 text-[11px] text-white/45 sm:text-xs"
        >
          <MapPinOff :size="13" aria-hidden="true" class="shrink-0 text-[#EA580C]" />
          <span class="shrink-0">ردِ آخر:</span>
          <bdi dir="ltr" class="truncate text-white/70">{{ props.path }}</bdi>
        </div>
      </div>

      <div class="mt-7 flex flex-col items-center gap-2">
        <div class="flex items-center gap-2" aria-hidden="true">
          <span
            v-for="slice in TOTAL_SLICES"
            :key="`slice-${slice}`"
            class="nf-slice-dot"
            :class="{ 'nf-slice-dot--found': slice <= foundSlices }"
          />
        </div>
        <p
          class="min-h-5 text-center text-xs font-semibold text-[#FDE68A]/85 sm:text-sm"
          aria-live="polite"
        >
          {{ helperText }}
        </p>
        <span class="text-[11px] text-white/45">{{ counterText }}</span>
      </div>

      <div class="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
        <ArrowFillButton
          to="/"
          size="lg"
          btn-text="برگرد به آشپزخونه"
          aria-label="بازگشت به صفحه اصلی پیتزا پابلو"
        />
        <GooeyButton
          variant="gold"
          size="lg"
          aria-label="رفتن به منوی غذا"
          @click="navigateTo('/menu')"
        >
          <span>دیدن منو</span>
        </GooeyButton>
      </div>

      <nav aria-label="مسیرهای پیشنهادی" class="mt-12 sm:mt-16">
        <p class="mb-3 text-center text-[11px] font-bold tracking-wide text-white/45">
          مسیرهای نجات
        </p>
        <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <li v-for="route in escapeRoutes" :key="route.to">
            <NuxtLink
              :to="route.to"
              class="group flex h-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition-colors duration-200 hover:border-[#F59E0B]/40 hover:bg-white/[0.07]"
            >
              <span
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/15 text-[#F59E0B] transition-colors duration-200 group-hover:bg-[#F59E0B]/25"
              >
                <component :is="route.icon" :size="20" aria-hidden="true" />
              </span>
              <span class="min-w-0">
                <span class="block text-sm font-bold text-white">{{ route.label }}</span>
                <span class="mt-0.5 block text-xs text-white/50">{{ route.hint }}</span>
              </span>
            </NuxtLink>
          </li>
        </ul>
      </nav>

      <p class="mt-10 text-center text-xs text-white/50">
        فکر می‌کنی این صفحه باید وجود داشته باشه؟
        <NuxtLink
          to="/about"
          class="font-bold text-[#FDE68A] underline decoration-[#FDE68A]/30 underline-offset-4 hover:decoration-[#FDE68A]"
        >
          به ما خبر بده
        </NuxtLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.nf-sky {
  background:
    radial-gradient(ellipse 120% 80% at 50% 0%, rgba(200, 30, 30, 0.16), transparent 62%),
    radial-gradient(ellipse 90% 60% at 50% 100%, rgba(234, 88, 12, 0.1), transparent 70%),
    linear-gradient(180deg, #0b0b0b 0%, #141414 55%, #0b0b0b 100%);
}

.nf-glow {
  background: radial-gradient(
    circle,
    rgba(245, 158, 11, 0.16) 0%,
    rgba(234, 88, 12, 0.08) 42%,
    transparent 68%
  );
  filter: blur(6px);
}

.nf-star {
  opacity: 0.35;
  animation: nf-twinkle 4.6s ease-in-out infinite;
}

@keyframes nf-twinkle {
  0%,
  100% {
    opacity: 0.18;
    transform: scale(0.85);
  }

  50% {
    opacity: 0.85;
    transform: scale(1);
  }
}

.nf-twinkle {
  animation: nf-twinkle 3.8s ease-in-out infinite;
}

.nf-drift {
  animation: nf-drift 9s ease-in-out infinite;
}

.nf-drift--a {
  animation-duration: 8.5s;
}

.nf-drift--b {
  animation-duration: 11s;
  animation-delay: -2s;
}

.nf-drift--c {
  animation-duration: 9.6s;
  animation-delay: -4s;
}

@keyframes nf-drift {
  0%,
  100% {
    transform: translate3d(0, 0, 0) rotate(-4deg);
  }

  50% {
    transform: translate3d(0, -14px, 0) rotate(4deg);
  }
}

.nf-digit {
  font-size: clamp(3.5rem, 15vw, 11rem);
  font-weight: 950;
  line-height: 0.9;
  letter-spacing: -0.04em;
  color: #ffffff;
  text-shadow: 0 10px 40px rgba(200, 30, 30, 0.35);
}

.nf-pizza {
  width: clamp(8.5rem, 32vw, 17.5rem);
  height: clamp(9.35rem, 35.2vw, 19.25rem);
  -webkit-tap-highlight-color: transparent;
}

.nf-pizza__ring {
  position: absolute;
  inset: 6% 2% 2%;
  border-radius: 9999px;
  border: 1px dashed rgba(253, 230, 138, 0.22);
  opacity: 0;
  transform: scale(0.9);
  transition:
    opacity 260ms var(--ease-out),
    transform 420ms var(--ease-out);
  pointer-events: none;
}

@media (hover: hover) and (pointer: fine) {
  .nf-pizza:hover .nf-pizza__ring {
    opacity: 1;
    transform: scale(1);
  }
}

.nf-pizza:focus-visible .nf-pizza__ring {
  opacity: 1;
  transform: scale(1);
}

.nf-pizza--bounce {
  animation: nf-pizza-bounce 480ms var(--ease-out);
}

@keyframes nf-pizza-bounce {
  0% {
    transform: scale(1);
  }

  35% {
    transform: scale(0.94) rotate(-2deg);
  }

  70% {
    transform: scale(1.04) rotate(1deg);
  }

  100% {
    transform: scale(1);
  }
}

.nf-wedge {
  fill: transparent;
  stroke: transparent;
  stroke-width: 1;
  transition: fill 320ms var(--ease-out);
}

.nf-wedge--lit {
  fill: rgba(253, 224, 71, 0.26);
  stroke: rgba(255, 247, 237, 0.35);
}

.nf-slice-dot {
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background-color: rgba(255, 255, 255, 0.14);
  transition:
    background-color 300ms var(--ease-out),
    transform 300ms var(--ease-out);
}

.nf-slice-dot--found {
  background-color: #f59e0b;
  transform: scale(1.15);
}

.nf-digit-caption {
  letter-spacing: 0.06em;
}

@media (prefers-reduced-motion: reduce) {
  .nf-star,
  .nf-twinkle,
  .nf-drift,
  .nf-pizza--bounce {
    animation: none !important;
  }

  .nf-star {
    opacity: 0.45;
  }
}
</style>
