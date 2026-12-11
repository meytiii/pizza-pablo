<script setup lang="ts">
import { computed } from 'vue'
import { LayoutGrid } from 'lucide-vue-next'
import ScribbleStorm404 from '~/components/ui/ScribbleStorm404.vue'

definePageMeta({
  storefrontNotFound: true,
})

const route = useRoute()
const isBackoffice = computed(() => route.path.startsWith('/backoffice'))

const requestEvent = useRequestEvent()
if (requestEvent) setResponseStatus(requestEvent, 404)

const handleHome = (e: MouseEvent) => {
  e.preventDefault()
  navigateTo('/')
}

useHead({
  title: 'صفحه پیدا نشد | پیتزا پابلو',
  meta: [{ name: 'robots', content: 'noindex' }],
})
</script>

<template>
  <main v-if="isBackoffice" class="flex min-h-[60vh] items-center justify-center px-4 py-16">
    <div
      class="w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center shadow-sm"
    >
      <div
        class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#C81E1E]"
      >
        <LayoutGrid :size="26" aria-hidden="true" />
      </div>
      <h1 class="text-lg font-extrabold text-[#141414]">این صفحه در پنل پیدا نشد</h1>
      <p class="mt-2 text-sm leading-7 text-[#525252]">
        آدرسی که وارد کردی در پنل مدیریت وجود نداره. از منوی کناری یکی از بخش‌های فعال رو انتخاب کن.
      </p>
      <NuxtLink
        to="/backoffice"
        class="touch-target mt-6 inline-flex items-center justify-center rounded-full bg-[#C81E1E] px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#991B1B]"
      >
        بازگشت به داشبورد
      </NuxtLink>
    </div>
  </main>

  <ScribbleStorm404 v-else home-href="/" height="100svh" @home="handleHome" />
</template>
