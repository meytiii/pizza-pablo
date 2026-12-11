import tailwindcss from '@tailwindcss/vite'

const env: Record<string, string | undefined> =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env ?? {}

const truthy = (value: unknown): boolean =>
  typeof value === 'string'
    ? ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase())
    : Boolean(value)

const mockApi = truthy(env.NUXT_PUBLIC_MOCK_API)
const mockPayment = truthy(env.NUXT_PUBLIC_MOCK_PAYMENT)
const mockOtp = truthy(env.NUXT_PUBLIC_MOCK_OTP)

if (env.NODE_ENV === 'production' && (mockApi || mockPayment || mockOtp)) {
  throw new Error(
    'Refusing to build: NUXT_PUBLIC_MOCK_API, NUXT_PUBLIC_MOCK_PAYMENT, or NUXT_PUBLIC_MOCK_OTP is enabled in a production build.'
  )
}

export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  devtools: { enabled: false },
  modules: ['@pinia/nuxt', '@nuxt/icon'],
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    public: {
      apiBase: 'http://127.0.0.1:8000',
      siteUrl: 'http://localhost:3000',
      mockApi: false,
      mockPayment: false,
      mockOtp: false,
    },
  },
  vite: {
    plugins: [
      tailwindcss(),
    ],
  },
  app: {
    pageTransition: { name: 'page' },
    head: {
      htmlAttrs: {
        lang: 'fa',
        dir: 'rtl',
      },
      title: 'پیتزا پابلو | فست‌فود دست‌ساز با مواد اولیه تازه',
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
        {
          name: 'description',
          content: 'تجربه طعم‌های اصیل و سالم؛ برگر، پیتزا ناپلی، پاستا و سالادهای ارگانیک دست‌ساز با ارسال گرم در پیتزا پابلو',
        },
        { name: 'theme-color', content: '#C81E1E' },
      ],
      link: [
        { rel: 'icon', type: 'image/png', sizes: '64x64', href: '/favicon.png' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
      ],
    },
  },
})
