<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowRight, ChefHat, Eye, EyeOff } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeStore } from '~/stores/backoffice'

const router = useRouter()
const backofficeStore = useBackofficeStore()
const { toEnglishDigits } = usePersian()

const phone = ref('')
const password = ref('')
const showPassword = ref(false)
const submitting = ref(false)
const errorMessage = ref('')
const touched = ref({ phone: false, password: false })
const showDemoCredentials = import.meta.dev

const phoneError = computed(() => {
  if (!touched.value.phone) return ''
  const digits = toEnglishDigits(phone.value).replace(/\D/g, '')
  return digits.length < 10 ? 'شماره موبایل معتبر وارد کنید.' : ''
})

const passwordError = computed(() => {
  if (!touched.value.password) return ''
  return password.value.length < 4 ? 'رمز عبور را وارد کنید.' : ''
})

function fillDemoCredentials() {
  phone.value = '09123456789'
  password.value = 'Test@1234'
  errorMessage.value = ''
}

async function handleSubmit() {
  touched.value.phone = true
  touched.value.password = true
  errorMessage.value = ''

  if (phoneError.value || passwordError.value) {
    errorMessage.value = 'لطفاً شماره موبایل و رمز عبور را کامل وارد کنید.'
    return
  }

  submitting.value = true
  try {
    await backofficeStore.login(toEnglishDigits(phone.value.trim()), password.value)
    toast.success('خوش آمدید')
    await router.replace('/backoffice')
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : 'ورود به پنل مدیریت ناموفق بود.'
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  await backofficeStore.hydrateSession()
  if (backofficeStore.isAuthenticated) {
    await router.replace('/backoffice')
  }
})

useHead({
  title: 'ورود مدیر | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <main class="flex min-h-screen items-center justify-center bg-[#F3F1ED] px-4 py-12">
    <div class="w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-6 shadow-md sm:p-8">
      <div class="mb-6 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3">
          <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C81E1E] text-white">
            <ChefHat class="h-6 w-6" />
          </div>
          <div>
            <h1 class="text-xl font-extrabold text-[#141414]">ورود به پنل مدیریت</h1>
            <p class="text-xs text-[#525252]">ویژه مدیران و آشپزخانه پیتزا پابلو</p>
          </div>
        </div>
        <NuxtLink
          to="/"
          class="touch-target inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#525252] hover:bg-[#FAF8F5] hover:text-[#141414]"
        >
          <ArrowRight class="h-3.5 w-3.5" />
          <span>فروشگاه</span>
        </NuxtLink>
      </div>

      <div v-if="showDemoCredentials" class="mb-5 rounded-2xl border border-[#E5E5E5] bg-[#FFFBEB] p-4 text-xs text-[#141414]">
        <p class="font-bold text-[#B45309]">اطلاعات آزمایشی مدیر در محیط تست:</p>
        <p class="mt-1">
          موبایل: <span dir="ltr" class="font-mono font-bold">09123456789</span> | رمز عبور:
          <span dir="ltr" class="font-mono font-bold">Test@1234</span>
        </p>
        <button
          type="button"
          class="touch-target mt-2.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#C81E1E] shadow-xs hover:bg-[#FAF8F5] active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)]"
          @click="fillDemoCredentials"
        >
          تکمیل خودکار اطلاعات آزمایشی
        </button>
      </div>

      <div
        v-if="errorMessage"
        role="alert"
        aria-live="polite"
        class="mb-4 rounded-xl border border-[#C81E1E]/25 bg-[#FEF2F2] p-3 text-sm font-medium text-[#C81E1E]"
      >
        {{ errorMessage }}
      </div>

      <form class="space-y-4" novalidate @submit.prevent="handleSubmit">
        <div>
          <label for="staff-phone" class="mb-1.5 block text-sm font-semibold text-[#141414]">
            شماره موبایل مدیر
          </label>
          <input
            id="staff-phone"
            v-model="phone"
            name="username"
            type="tel"
            dir="ltr"
            autocomplete="username"
            inputmode="tel"
            required
            placeholder="09123456789"
            class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-3 text-sm text-[#141414] focus:border-[#C81E1E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-border-focus)]"
            :aria-invalid="Boolean(phoneError)"
            @blur="touched.phone = true"
          />
          <p v-if="phoneError" class="mt-1 text-xs font-medium text-[#C81E1E]">
            {{ phoneError }}
          </p>
        </div>

        <div>
          <label for="staff-password" class="mb-1.5 block text-sm font-semibold text-[#141414]">
            رمز عبور
          </label>
          <div class="relative" dir="ltr">
            <input
              id="staff-password"
              v-model="password"
              name="password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              required
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] py-3 ps-4 pe-12 text-sm text-[#141414] focus:border-[#C81E1E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-border-focus)]"
              :aria-invalid="Boolean(passwordError)"
              @blur="touched.password = true"
            />
            <button
              type="button"
              class="touch-target absolute inset-y-0 end-1 flex items-center justify-center rounded-lg px-2 text-[#525252] hover:text-[#141414]"
              :aria-label="showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'"
              :aria-pressed="showPassword"
              @click="showPassword = !showPassword"
            >
              <EyeOff v-if="showPassword" class="h-4 w-4" aria-hidden="true" />
              <Eye v-else class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p v-if="passwordError" class="mt-1 text-xs font-medium text-[#C81E1E]">
            {{ passwordError }}
          </p>
        </div>

        <button
          type="submit"
          :disabled="submitting"
          class="touch-target w-full rounded-full bg-[#C81E1E] py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-60"
        >
          {{ submitting ? 'در حال ورود...' : 'ورود به پنل مدیریت' }}
        </button>
      </form>
    </div>
  </main>
</template>
