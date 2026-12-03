<script setup lang="ts">
import { ref } from 'vue'
import BlurReveal from '~/components/ui/BlurReveal.vue'
import {
  Calendar,
  Clock,
  Users,
  Phone,
  Mail,
  User,
  CheckCircle2,
  MapPin,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { usePersian } from '~/composables/usePersian'
import GooeyButton from '~/components/ui/GooeyButton.vue'

const { toPersianDigits } = usePersian()

const form = ref({
  fullName: '',
  phone: '',
  guestsCount: 2,
  date: '',
  time: '20:00',
  notes: '',
})

const isSubmitting = ref(false)
const isSubmitted = ref(false)

const guestOptions = [1, 2, 3, 4, 5, 6, 8, 10]
const timeSlots = ['13:00', '14:30', '19:30', '20:30', '21:30', '22:30']

const handleReservation = async () => {
  if (!form.value.fullName || !form.value.phone) {
    toast.error('لطفاً نام و شماره تماس خود را وارد نمایید')
    return
  }

  isSubmitting.value = true
  await new Promise(resolve => setTimeout(resolve, 800))
  isSubmitting.value = false
  isSubmitted.value = true

  toast.success('درخواست رزرو میز با موفقیت ثبت شد', {
    description: `میز ${toPersianDigits(form.value.guestsCount)} نفره برای ${form.value.fullName} ثبت گردید. همکاران ما جهت تایید با شما تماس خواهند گرفت.`,
  })
}
</script>

<template>
  <section
    id="reservation"
    class="relative bg-[var(--color-surface-warm)] py-16 sm:py-24"
    aria-label="رزرو آنلاین میز"
  >
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
        
        <div class="space-y-6 lg:col-span-5">
          <BlurReveal
            as="h2"
            class="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[var(--color-brand-black)] leading-tight"
            text="میز خود را در محیط آرام و صمیمی پیتزا پابلو رزرو کنید"
          />

          <p class="text-xs sm:text-sm text-[var(--color-text-secondary)] leading-relaxed">
            برای دورهمی‌های خانوادگی، قرارهای کاری یا جشن‌های دوستانه، میز دلخواهتان را از پیش آماده می‌کنیم تا بدون انتظار، از تازه‌ترین دست‌پخت‌های سرآشپز لذت ببرید.
          </p>

          
          <div class="space-y-3 pt-2">
            <div class="flex items-center gap-3.5 rounded-2xl bg-white p-4 border border-[var(--color-border-subtle)] shadow-xs">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-brand-red-soft)] text-[var(--color-brand-red)]">
                <MapPin :size="20" />
              </div>
              <div class="text-xs">
                <p class="font-bold text-[var(--color-text-primary)]">آدرس رستوران</p>
                <p class="text-[var(--color-text-secondary)] mt-0.5">تهران، خیابان ولیعصر، نرسیده به پارک‌وی، پلاک ۱۲۴</p>
              </div>
            </div>

            <div class="flex items-center gap-3.5 rounded-2xl bg-white p-4 border border-[var(--color-border-subtle)] shadow-xs">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-brand-red-soft)] text-[var(--color-brand-red)]">
                <Phone :size="20" />
              </div>
              <div class="text-xs">
                <p class="font-bold text-[var(--color-text-primary)]">شماره تماس و پشتیبانی رزرو</p>
                <bdi class="text-[var(--color-text-primary)] font-bold mt-0.5 inline-block">۰۲۱-۲۲۰۰۵۵۸۸</bdi>
              </div>
            </div>

            <div class="flex items-center gap-3.5 rounded-2xl bg-white p-4 border border-[var(--color-border-subtle)] shadow-xs">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-brand-red-soft)] text-[var(--color-brand-red)]">
                <Clock :size="20" />
              </div>
              <div class="text-xs">
                <p class="font-bold text-[var(--color-text-primary)]">ساعات پذیرایی حضوری</p>
                <p class="text-[var(--color-text-secondary)] mt-0.5">همه‌روزه از ۱۲:۰۰ ظهر الی ۲۴:۰۰ شب (بدون تعطیلی)</p>
              </div>
            </div>
          </div>
        </div>

        
        <div class="lg:col-span-7">
          <div
            class="rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 sm:p-10 shadow-[var(--shadow-lg)]"
          >
            
            <div
              v-if="isSubmitted"
              class="flex flex-col items-center justify-center py-10 text-center space-y-4"
            >
              <div class="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-success-bg)] text-[var(--color-brand-success)]">
                <CheckCircle2 :size="36" />
              </div>
              <h3 class="text-xl font-bold text-[var(--color-text-primary)]">
                درخواست رزرو شما ثبت گردید
              </h3>
              <p class="max-w-md text-xs sm:text-sm text-[var(--color-text-secondary)] leading-relaxed">
                از انتخاب پیتزا پابلو سپاسگزاریم. مشخصات رزرو شما بررسی و پیامک تایید نهایی به شماره <strong>{{ form.phone }}</strong> ارسال خواهد شد.
              </p>
              <button
                type="button"
                @click="isSubmitted = false"
                class="touch-target rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-6 py-2.5 text-xs font-bold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-warm)]"
              >
                ثبت رزرو میز جدید
              </button>
            </div>

            
            <form v-else @submit.prevent="handleReservation" class="space-y-5">
              <div class="border-b border-[var(--color-border-subtle)] pb-4">
                <h3 class="text-lg font-bold text-[var(--color-text-primary)]">
                  فرم درخواست رزرو میز
                </h3>
                <p class="text-xs text-[var(--color-text-secondary)] mt-1">
                  مشخصات خود را تکمیل کنید تا بهترین میز برای شما مهیا شود.
                </p>
              </div>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="space-y-1.5">
                  <label for="res-full-name" class="block text-xs font-bold text-[var(--color-text-primary)]">
                    نام و نام خانوادگی *
                  </label>
                  <div class="relative">
                    <User :size="16" aria-hidden="true" class="absolute start-3.5 top-4 text-[var(--color-text-muted)]" />
                    <input
                      id="res-full-name"
                      v-model="form.fullName"
                      type="text"
                      required
                      autocomplete="name"
                      placeholder="مثال: سارا محمدی"
                      class="h-12 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/50 ps-10 pe-3.5 text-xs text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:border-[var(--color-brand-red)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-border-focus)]"
                    />
                  </div>
                </div>

                <div class="space-y-1.5">
                  <label for="res-phone" class="block text-xs font-bold text-[var(--color-text-primary)]">
                    شماره همراه *
                  </label>
                  <div class="relative">
                    <Phone :size="16" aria-hidden="true" class="absolute start-3.5 top-4 text-[var(--color-text-muted)]" />
                    <input
                      id="res-phone"
                      v-model="form.phone"
                      type="tel"
                      required
                      inputmode="tel"
                      autocomplete="tel"
                      placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                      dir="ltr"
                      class="h-12 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/50 ps-10 pe-3.5 text-xs text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] text-end focus:border-[var(--color-brand-red)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-border-focus)]"
                    />
                  </div>
                </div>
              </div>

              <div class="space-y-2">
                <span id="res-guests-label" class="block text-xs font-bold text-[var(--color-text-primary)]">
                  تعداد نفرات
                </span>
                <div class="flex flex-wrap gap-2" role="group" aria-labelledby="res-guests-label">
                  <button
                    v-for="count in guestOptions"
                    :key="count"
                    type="button"
                    :aria-pressed="form.guestsCount === count"
                    @click="form.guestsCount = count"
                    class="touch-target flex h-11 min-w-11 items-center justify-center rounded-xl border px-3 text-xs font-bold transition-[border-color,background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
                    :class="
                      form.guestsCount === count
                        ? 'border-[var(--color-brand-red)] bg-[var(--color-brand-red)] text-white shadow-xs'
                        : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/60 text-[var(--color-text-primary)] hover:border-[var(--color-brand-red)]'
                    "
                  >
                    {{ toPersianDigits(count) }} نفر
                  </button>
                </div>
              </div>

              <div class="space-y-2">
                <span id="res-time-label" class="block text-xs font-bold text-[var(--color-text-primary)]">
                  ساعت حضور
                </span>
                <div class="grid grid-cols-3 sm:grid-cols-6 gap-2" role="group" aria-labelledby="res-time-label">
                  <button
                    v-for="slot in timeSlots"
                    :key="slot"
                    type="button"
                    :aria-pressed="form.time === slot"
                    @click="form.time = slot"
                    class="touch-target flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-[border-color,background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
                    :class="
                      form.time === slot
                        ? 'border-[var(--color-brand-red)] bg-[var(--color-brand-red)] text-white'
                        : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/60 text-[var(--color-text-primary)] hover:border-[var(--color-brand-red)]'
                    "
                  >
                    <bdi>{{ slot }}</bdi>
                  </button>
                </div>
              </div>

              <div class="space-y-1.5">
                <label for="res-notes" class="block text-xs font-bold text-[var(--color-text-primary)]">
                  توضیحات تکمیلی (مناسبت خاص، صندلی کودک و...)
                </label>
                <textarea
                  id="res-notes"
                  v-model="form.notes"
                  v-autogrow
                  rows="2"
                  placeholder="در صورت داشتن درخواست خاص یا برگزاری جشن تولد اینجا یادداشت بفرمایید..."
                  class="w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/50 p-3 text-xs text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:border-[var(--color-brand-red)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-border-focus)]"
                />
              </div>

              
              <GooeyButton
                type="submit"
                variant="primary"
                size="lg"
                :disabled="isSubmitting"
                class="w-full"
                aria-label="ثبت درخواست رزرو میز رستوران"
              >
                <span v-if="isSubmitting">در حال ارسال درخواست...</span>
                <span v-else>ثبت درخواست رزرو میز</span>
              </GooeyButton>
            </form>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

