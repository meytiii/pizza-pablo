<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { ArrowRight, Plus, Minus, Clock, Heart } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { storefrontApi } from '~/api'
import { useCartStore } from '~/stores/cart'
import { useReceiptStore } from '~/stores/receipt'
import { useFavoritesStore } from '~/stores/favorites'
import { usePersian } from '~/composables/usePersian'
import type { CartItemAddOn, ProductAddOnPublic, ProductDetailPublic } from '~/types'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import LazyImage from '~/components/ui/LazyImage.vue'
import BlurReveal from '~/components/ui/BlurReveal.vue'
import AppBreadcrumbs from '~/components/ui/AppBreadcrumbs.vue'
import ProductDetailSkeleton from '~/components/skeletons/ProductDetailSkeleton.vue'

const route = useRoute()
const cartStore = useCartStore()
const receiptStore = useReceiptStore()
const favoritesStore = useFavoritesStore()
const { toPersianDigits, formatToman } = usePersian()

const runtimeConfig = useRuntimeConfig()
const siteUrl = computed(() => String(runtimeConfig.public.siteUrl).replace(/\/+$/, ''))

const absoluteImage = computed(() => {
  const src = product.value?.image_url
  if (!src) return undefined
  return [src.startsWith('/') ? `${siteUrl.value}${src}` : src]
})

const isFav = computed(() =>
  product.value ? favoritesStore.isFavorite(product.value.id) : false
)
const isFavBusy = computed(() =>
  product.value ? favoritesStore.isToggling(product.value.id) : false
)

const handleToggleFavorite = async () => {
  if (!product.value) return
  try {
    const added = await favoritesStore.toggleFavorite(product.value.id)
    if (favoritesStore.loaded) {
      toast.success(added ? 'به علاقه‌مندی‌ها اضافه شد' : 'از علاقه‌مندی‌ها حذف شد')
    }
  } catch (err: any) {
    toast.error(err?.message || 'خطا در به‌روزرسانی علاقه‌مندی‌ها')
  }
}

const product = useState<ProductDetailPublic | null>('product-detail', () => null)
const loading = useState<boolean>('product-detail-loading', () => true)
const error = useState<string | null>('product-detail-error', () => null)
const quantity = ref(1)
const addonQuantities = ref<Record<number, number>>({})

const loadProduct = async () => {
  loading.value = true
  error.value = null
  try {
    const slug = String(route.params.slug || '')
    const data = await storefrontApi.catalog.getProductBySlug(slug)
    product.value = data
    const map: Record<number, number> = {}
    for (const addon of data.addons) {
      map[addon.addon_id] = addon.min_quantity > 0 ? addon.min_quantity : 0
    }
    addonQuantities.value = map
  } catch (err: any) {
    error.value = err?.message || 'محصول مورد نظر یافت نشد.'
  } finally {
    loading.value = false
  }
}

if (import.meta.server) {
  await loadProduct()
  const requestEvent = useRequestEvent()
  if (requestEvent && error.value) setResponseStatus(requestEvent, 404)
}
onMounted(() => {
  if (product.value?.slug !== String(route.params.slug || '')) loadProduct()
})
watch(() => route.params.slug, () => {
  product.value = null
  error.value = null
  loading.value = true
  addonQuantities.value = {}
  quantity.value = 1
  loadProduct()
})

const maxQty = 99

const isAvailable = computed(() => {
  return Boolean(product.value && product.value.status === 'AVAILABLE')
})

const setAddonQty = (addon: ProductAddOnPublic, delta: number) => {
  const current = addonQuantities.value[addon.addon_id] ?? 0
  const next = Math.min(addon.max_quantity, Math.max(0, current + delta))
  addonQuantities.value = {
    ...addonQuantities.value,
    [addon.addon_id]: next,
  }
}

const selectedAddonsList = computed<CartItemAddOn[]>(() => {
  if (!product.value) return []
  return product.value.addons
    .map(addon => ({
      addon_id: addon.addon_id,
      name: addon.name,
      price: addon.price,
      quantity: addonQuantities.value[addon.addon_id] ?? 0,
      min_quantity: addon.min_quantity,
      max_quantity: addon.max_quantity,
    }))
    .filter(a => a.quantity > 0)
})

const addonsTotal = computed(() => {
  return selectedAddonsList.value.reduce((sum, a) => sum + a.price * a.quantity, 0)
})

const totalPrice = computed(() => {
  if (!product.value) return 0
  return product.value.price * quantity.value + addonsTotal.value
})

const handleAddToCart = () => {
  if (!product.value || !isAvailable.value) return
  cartStore.addItem(product.value, quantity.value, selectedAddonsList.value)
  receiptStore.print({
    title: product.value.name,
    detail: [
      `${toPersianDigits(quantity.value)} عدد`,
      selectedAddonsList.value.length > 0
        ? `${toPersianDigits(selectedAddonsList.value.length)} افزودنی`
        : '',
    ]
      .filter(Boolean)
      .join(' • '),
    figure: formatToman(totalPrice.value),
    action: { label: 'مشاهده سبد', target: 'cart' },
  })
}

useHead(() => ({
  title: product.value ? `${product.value.name} | پیتزا پابلو` : 'جزئیات محصول | پیتزا پابلو',
  meta: [
    {
      name: 'description',
      content: product.value
        ? product.value.description.trim().slice(0, 160)
          || `${product.value.name} از دسته ${product.value.category.name} را با ارسال گرم از پیتزا پابلو سفارش دهید.`
        : 'جزئیات و قیمت غذاهای پیتزا پابلو',
    },
  ],
  script: product.value
    ? [{
        type: 'application/ld+json',
        innerHTML: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.value.name,
          description: product.value.description,
          sku: String(product.value.id),
          category: product.value.category.name,
          image: absoluteImage.value,
          offers: {
            '@type': 'Offer',
            url: `${siteUrl.value}/products/${product.value.slug}`,
            priceCurrency: 'IRR',
            price: product.value.price * 10,
            availability: product.value.status === 'AVAILABLE'
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
          },
        }),
      }]
    : [],
}))

const breadcrumbs = computed(() => {
  const items = [{ label: 'خانه', to: '/' }, { label: 'منو', to: '/menu' }]
  if (product.value) {
    items.push(
      { label: product.value.category.name, to: `/menu?category=${product.value.category.slug}` },
      { label: product.value.name, to: '' },
    )
  }
  return items
})
</script>

<template>
  <main class="min-h-screen py-8 sm:py-14 bg-[var(--color-surface-soft)]/40">
    <div class="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-6">
      <AppBreadcrumbs :items="breadcrumbs" />

      <div class="flex items-center justify-between gap-4">
        <NuxtLink
          to="/menu"
          class="touch-target inline-flex items-center gap-2 text-xs font-bold text-[var(--color-text-secondary)] hover:text-[var(--color-brand-red)]"
        >
          <ArrowRight :size="15" aria-hidden="true" class="icon-directional" />
          <span>بازگشت به منو</span>
        </NuxtLink>

        <NuxtLink
          v-if="product"
          :to="`/menu?category=${product.category.slug}`"
          class="touch-target inline-flex items-center rounded-full border border-[var(--color-border-subtle)] bg-white px-3.5 py-1.5 text-xs font-bold text-[var(--color-brand-red)] hover:border-[var(--color-brand-red)]"
        >
          دسته: {{ product.category.name }}
        </NuxtLink>
      </div>

      <ProductDetailSkeleton v-if="loading" />

      <div
        v-else-if="error || !product"
        class="rounded-3xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] p-10 text-center space-y-4"
      >
        <h1 class="text-lg font-bold text-[var(--color-danger)]">
          {{ error || 'محصول یافت نشد' }}
        </h1>
        <NuxtLink
          to="/menu"
          class="touch-target inline-flex items-center justify-center rounded-full bg-[var(--color-brand-red)] px-6 py-2.5 text-xs font-bold text-white"
        >
          بازگشت به منوی غذاها
        </NuxtLink>
      </div>

      <article
        v-else
        class="rounded-3xl border border-[var(--color-border-subtle)] bg-white p-6 sm:p-10 shadow-[var(--shadow-md)] space-y-8"
      >
        <div class="grid grid-cols-1 gap-8 md:grid-cols-12 items-start">
          <div class="md:col-span-5 flex items-center justify-center rounded-2xl bg-[var(--color-surface-soft)] p-6 border border-[var(--color-border-subtle)]">
            <div class="aspect-square w-full max-w-[300px]">
              <LazyImage
                :src="product.image_url || '/img/placeholder.webp'"
                :alt="product.name"
                width="320"
                height="320"
                loading="eager"
                rounded="full"
                img-class="h-full w-full rounded-full object-cover shadow-sm"
              />
            </div>
          </div>

          <div class="md:col-span-7 space-y-5">
            <div class="flex flex-wrap items-center gap-2">
              <span
                v-if="!isAvailable"
                class="rounded-full bg-[var(--color-danger-bg)] px-3 py-1 text-xs font-bold text-[var(--color-danger)]"
              >
                ناموجود
              </span>
              <span
                v-if="product.is_discounted"
                class="rounded-full bg-[var(--color-accent-orange-soft)] px-3 py-1 text-xs font-bold text-[var(--color-accent-orange-text)]"
              >
                {{ toPersianDigits(product.discount_percent) }}٪ تخفیف
              </span>
              <span
                v-if="product.is_main_dish"
                class="rounded-full bg-[var(--color-surface-soft)] px-3 py-1 text-xs font-semibold text-[var(--color-brand-black)]"
              >
                غذای اصلی
              </span>
            </div>

            <div class="flex items-start justify-between gap-4">
              <BlurReveal
                as="h1"
                class="text-2xl sm:text-3xl font-extrabold text-[var(--color-brand-black)]"
                :text="product.name"
              />
              <button
                type="button"
                :disabled="isFavBusy"
                :aria-pressed="isFav"
                :aria-label="isFav ? `حذف ${product.name} از علاقه‌مندی‌ها` : `افزودن ${product.name} به علاقه‌مندی‌ها`"
                @click="handleToggleFavorite"
                class="touch-target flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-50"
                :class="
                  isFav
                    ? 'border-[var(--color-brand-red)]/30 bg-[var(--color-brand-red-soft)] text-[var(--color-brand-red)]'
                    : 'bg-white text-[var(--color-text-secondary)] hover:border-[var(--color-brand-red)]/40 hover:text-[var(--color-brand-red)]'
                "
              >
                <Heart
                  :size="20"
                  :stroke-width="2"
                  :fill="isFav ? 'currentColor' : 'none'"
                  aria-hidden="true"
                />
              </button>
            </div>

            <p class="text-sm leading-relaxed text-[var(--color-text-secondary)]">
              {{ product.description }}
            </p>

            <div class="flex flex-wrap items-center gap-4 text-xs text-[var(--color-text-secondary)]">
              <span class="inline-flex items-center gap-1.5 font-semibold text-[var(--color-text-primary)]">
                <Clock :size="15" aria-hidden="true" class="text-[var(--color-accent-orange)]" />
                <span>زمان آماده‌سازی: {{ toPersianDigits(product.prep_time_minutes) }} دقیقه</span>
              </span>
            </div>

            <div class="flex items-baseline gap-3 pt-1">
              <span class="text-2xl font-extrabold text-[var(--color-brand-red)]">
                {{ formatToman(product.price) }}
              </span>
              <span
                v-if="product.is_discounted && product.compare_at_price"
                class="text-sm text-[var(--color-text-muted)] line-through"
              >
                {{ formatToman(product.compare_at_price) }}
              </span>
            </div>

            <div
              v-if="product.addons.length > 0"
              v-reveal
              class="space-y-3 pt-4 border-t border-[var(--color-border-subtle)]"
            >
              <h2 class="text-sm font-bold text-[var(--color-text-primary)]">
                افزودنی‌های اختیاری این ردیف
              </h2>
              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div
                  v-for="addon in product.addons"
                  :key="addon.addon_id"
                  class="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)]/60 p-3"
                >
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-[var(--color-text-primary)] truncate">
                      {{ addon.name }}
                    </p>
                    <p class="text-[11px] text-[var(--color-text-secondary)]">
                      +{{ formatToman(addon.price) }} (حداکثر {{ toPersianDigits(addon.max_quantity) }})
                    </p>
                  </div>
                  <div class="flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-white px-1.5 py-1 shrink-0">
                    <button
                      type="button"
                      :disabled="(addonQuantities[addon.addon_id] ?? 0) <= 0"
                      @click="setAddonQty(addon, -1)"
                      class="touch-target flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--color-surface-soft)] disabled:opacity-40"
                      :aria-label="`کاهش ${addon.name}`"
                    >
                      <Minus :size="14" aria-hidden="true" />
                    </button>
                    <span class="w-5 text-center text-xs font-bold">
                      {{ toPersianDigits(addonQuantities[addon.addon_id] ?? 0) }}
                    </span>
                    <button
                      type="button"
                      :disabled="(addonQuantities[addon.addon_id] ?? 0) >= addon.max_quantity"
                      @click="setAddonQty(addon, 1)"
                      class="touch-target flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--color-surface-soft)] disabled:opacity-40"
                      :aria-label="`افزایش ${addon.name}`"
                    >
                      <Plus :size="14" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row items-center gap-4 pt-4 border-t border-[var(--color-border-subtle)]">
              <div class="flex items-center gap-3 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] px-3 py-1.5">
                <button
                  type="button"
                  :disabled="!isAvailable || quantity <= 1"
                  @click="quantity = Math.max(1, quantity - 1)"
                  class="touch-target flex h-9 w-9 items-center justify-center rounded-full hover:bg-white disabled:opacity-40"
                  aria-label="کاهش تعداد"
                >
                  <Minus :size="16" aria-hidden="true" />
                </button>
                <span class="w-8 text-center text-sm font-bold">
                  {{ toPersianDigits(quantity) }}
                </span>
                <button
                  type="button"
                  :disabled="!isAvailable || quantity >= maxQty"
                  @click="quantity = Math.min(maxQty, quantity + 1)"
                  class="touch-target flex h-9 w-9 items-center justify-center rounded-full hover:bg-white disabled:opacity-40"
                  aria-label="افزایش تعداد"
                >
                  <Plus :size="16" aria-hidden="true" />
                </button>
              </div>

              <GooeyButton
                variant="primary"
                size="lg"
                :disabled="!isAvailable"
                class="flex-1 w-full !justify-between"
                @click="handleAddToCart"
              >
                <span>{{ isAvailable ? 'افزودن به سبد خرید' : 'این محصول ناموجود است' }}</span>
                <span v-if="isAvailable" class="text-sm font-extrabold text-[var(--color-accent-yellow-soft)]">
                  {{ formatToman(totalPrice) }}
                </span>
              </GooeyButton>
            </div>
          </div>
        </div>
      </article>
    </div>
  </main>
</template>
