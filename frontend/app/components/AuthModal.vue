<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { X, Phone, RefreshCw } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useAuthStore } from '~/stores/auth'
import { usePersian } from '~/composables/usePersian'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import ArrowFillButton from '~/components/ui/ArrowFillButton.vue'
import OtpInput from '~/components/ui/OtpInput.vue'

const authStore = useAuthStore()
const { toPersianDigits, toEnglishDigits, formatCountdown } = usePersian()
const showSampleAccount = import.meta.dev

const dialogRef = ref<HTMLDialogElement | null>(null)
const otpInputRef = ref<InstanceType<typeof OtpInput> | null>(null)
const step = ref<'phone' | 'otp'>('phone')
const phone = ref('')
const code = ref('')
const devCodeHint = ref<string | null>(null)
const phoneError = ref('')
const codeError = ref('')
const isSubmitting = ref(false)
const isCelebrating = ref(false)
const countdownSeconds = ref(0)
let timerHandle: ReturnType<typeof setInterval> | null = null

const stopTimer = () => {
  if (timerHandle) {
    clearInterval(timerHandle)
    timerHandle = null
  }
}

const startTimer = (seconds: number) => {
  stopTimer()
  countdownSeconds.value = seconds
  timerHandle = setInterval(() => {
    if (countdownSeconds.value <= 1) {
      countdownSeconds.value = 0
      stopTimer()
    } else {
      countdownSeconds.value -= 1
    }
  }, 1000)
}

const requestClose = async () => {
  await closeDialogSmoothly(dialogRef.value)
  authStore.closeAuthModal()
}

useDialogLightDismiss(dialogRef, requestClose)

watch(
  () => authStore.authModalOpen,
  (isOpen) => {
    if (isOpen) {
      step.value = 'phone'
      code.value = ''
      phoneError.value = ''
      codeError.value = ''
      devCodeHint.value = null
      dialogRef.value?.showModal()
      return
    }
    if (isCelebrating.value) return
    stopTimer()
    if (dialogRef.value?.open) {
      dialogRef.value.close()
    }
  }
)

onUnmounted(() => {
  stopTimer()
})

const canResend = computed(() => countdownSeconds.value === 0 && !isSubmitting.value)

const handleRequestOtp = async () => {
  phoneError.value = ''
  const cleaned = toEnglishDigits(phone.value).replace(/\D/g, '')
  if (!cleaned) {
    phoneError.value = 'لطفاً شماره موبایل خود را وارد کنید.'
    return
  }

  isSubmitting.value = true
  try {
    const res = await authStore.requestOtp(cleaned)
    devCodeHint.value = res.dev_code ?? null
    step.value = 'otp'
    code.value = ''
    otpInputRef.value?.reset(true)
    startTimer(res.expires_in || 120)
    toast.success('کد تایید ارسال شد')
  } catch (err: any) {
    phoneError.value = err?.message || 'خطا در ارسال کد تایید.'
  } finally {
    isSubmitting.value = false
  }
}

const handleCodeInput = (value: string) => {
  code.value = value
  codeError.value = ''
}

const handleVerifyOtp = async () => {
  if (isSubmitting.value || isCelebrating.value) return
  codeError.value = ''
  const cleanedCode = toEnglishDigits(code.value).replace(/\D/g, '')
  if (cleanedCode.length !== 6) {
    codeError.value = 'کد تایید باید ۶ رقم باشد.'
    return
  }

  isSubmitting.value = true
  isCelebrating.value = true
  let failed = false
  try {
    await authStore.verifyOtp(toEnglishDigits(phone.value), cleanedCode)
    await otpInputRef.value?.celebrate()
    toast.success('ورود با موفقیت انجام شد')
  } catch (err: any) {
    codeError.value = err?.message || 'کد تایید نامعتبر است.'
    failed = true
  } finally {
    isSubmitting.value = false
    isCelebrating.value = false
  }

  if (failed) {
    otpInputRef.value?.focusFirst()
    return
  }

  stopTimer()
  await closeDialogSmoothly(dialogRef.value)
}
</script>

<template>
  <dialog
    ref="dialogRef"
    closedby="any"
    aria-labelledby="auth-modal-title"
    @close="authStore.closeAuthModal"
    class="modal-top-layer fixed inset-0 m-auto z-50 w-[94%] max-w-md rounded-3xl border border-[var(--color-border-subtle)] bg-white p-0 shadow-[var(--shadow-lg)]"
  >
    <div class="flex flex-col overflow-hidden">
      <div class="flex items-center justify-between border-b border-[var(--color-border-subtle)] px-6 py-4">
        <h1 id="auth-modal-title" class="text-base font-bold text-[var(--color-brand-black)]">
          {{ step === 'phone' ? 'ورود یا ثبت‌نام با موبایل' : 'تایید کد پیامکی' }}
        </h1>
        <button
          type="button"
          @click="requestClose"
          class="touch-target flex h-10 w-10 items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-soft)]"
          aria-label="بستن پنجره ورود"
        >
          <X :size="20" aria-hidden="true" />
        </button>
      </div>

      <div class="p-6">
        <form v-if="step === 'phone'" @submit.prevent="handleRequestOtp" class="space-y-4">
          <p class="text-xs leading-relaxed text-[var(--color-text-secondary)]">
            برای ثبت سفارش، مشاهده وضعیت لحظه‌ای و مدیریت آدرس‌ها، شماره موبایل خود را وارد کنید.
          </p>

          <div class="space-y-1.5">
            <label for="auth-phone-input" class="block text-xs font-bold text-[var(--color-text-primary)]">
              شماره موبایل <span aria-hidden="true">*</span>
            </label>
            <div
              class="flex h-12 items-center gap-2 rounded-xl border bg-white ps-3.5 pe-3.5 transition-colors duration-200 focus-within:ring-2"
              :class="
                phoneError
                  ? 'border-[var(--color-danger)] focus-within:border-[var(--color-danger)] focus-within:ring-[var(--color-danger)]/20'
                  : 'border-[var(--color-border-subtle)] focus-within:border-[var(--color-brand-red)] focus-within:ring-[var(--color-border-focus)]'
              "
            >
              <Phone :size="16" aria-hidden="true" class="shrink-0 text-[var(--color-text-muted)]" />
              <input
                id="auth-phone-input"
                v-model="phone"
                type="tel"
                name="phone"
                inputmode="tel"
                autocomplete="tel"
                enterkeyhint="next"
                required
                autofocus
                placeholder="۰۹۱۲۰۰۰۰۰۰۰"
                :aria-invalid="Boolean(phoneError)"
                :aria-describedby="phoneError ? 'auth-phone-error' : 'auth-phone-hint'"
                @input="phoneError = ''"
                dir="ltr"
                class="h-full min-w-0 flex-1 bg-transparent text-start text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none"
              />
            </div>
            <p id="auth-phone-hint" class="text-[11px] text-[var(--color-text-secondary)]">
              مثال: ۰۹۱۲۰۰۰۰۰۰۰
              <template v-if="showSampleAccount">
                (کاربر نمونه برای آزمایش: <bdi>09120000000</bdi>)
              </template>
            </p>
            <p v-if="phoneError" id="auth-phone-error" role="alert" class="text-xs font-medium text-[var(--color-danger)]">
              {{ phoneError }}
            </p>
          </div>

          <ArrowFillButton
            type="submit"
            size="md"
            block
            :disabled="isSubmitting"
            :btn-text="isSubmitting ? 'در حال ارسال کد...' : 'ارسال کد تایید'"
          />
        </form>

        <form v-else @submit.prevent="handleVerifyOtp" class="space-y-4">
          <div class="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
            <span>
              کد ۶ رقمی به شماره <strong class="text-[var(--color-text-primary)]"><bdi>{{ toPersianDigits(phone) }}</bdi></strong> ارسال شد.
            </span>
            <button
              type="button"
              @click="step = 'phone'"
              class="touch-target px-2 font-bold text-[var(--color-brand-red)] hover:underline"
            >
              تغییر شماره
            </button>
          </div>

          <div
            v-if="devCodeHint"
            class="rounded-xl border border-[var(--color-info)]/30 bg-[var(--color-info-bg)] px-3.5 py-2.5 text-xs text-[var(--color-text-primary)]"
          >
            <span>حالت آزمایشی (شبیه‌ساز کنسول سرور): کد تایید شما </span>
            <button
              type="button"
              @click="devCodeHint && handleCodeInput(devCodeHint)"
              class="touch-target font-extrabold text-[var(--color-brand-red)] underline mx-1 px-1.5"
            >
              <bdi>{{ devCodeHint }}</bdi>
            </button>
          </div>

          <div class="space-y-1.5">
            <span id="auth-otp-label" class="block text-xs font-bold text-[var(--color-text-primary)]">
              کد تایید ۶ رقمی <span aria-hidden="true">*</span>
            </span>
            <OtpInput
              ref="otpInputRef"
              :model-value="code"
              :length="6"
              :invalid="Boolean(codeError)"
              :checking="isSubmitting"
              :disabled="isSubmitting"
              aria-label="کد تایید ۶ رقمی"
              aria-labelledby="auth-otp-label"
              @update:model-value="handleCodeInput"
              @complete="handleVerifyOtp"
            />
            <p v-if="codeError" id="auth-code-error" role="alert" class="text-xs font-medium text-[var(--color-danger)]">
              {{ codeError }}
            </p>
          </div>

          <div class="flex items-center justify-between text-xs">
            <span v-if="countdownSeconds > 0" class="text-[var(--color-text-secondary)]">
              زمان باقی‌مانده: <strong>{{ formatCountdown(countdownSeconds) }}</strong>
            </span>
            <button
              v-else
              type="button"
              :disabled="!canResend"
              @click="handleRequestOtp"
              class="touch-target inline-flex items-center gap-1.5 px-2 font-bold text-[var(--color-brand-red)] hover:underline"
            >
              <RefreshCw :size="13" aria-hidden="true" />
              <span>ارسال مجدد کد</span>
            </button>
          </div>

          <GooeyButton
            type="submit"
            variant="primary"
            size="md"
            :disabled="isSubmitting"
            class="w-full"
          >
            <span>{{ isSubmitting ? 'در حال بررسی...' : 'تایید و ورود' }}</span>
          </GooeyButton>
        </form>
      </div>
    </div>
  </dialog>
</template>
