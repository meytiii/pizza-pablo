<script setup lang="ts">
import { computed } from 'vue'
import { Plus, Clock, Heart } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import type { ProductSummaryPublic } from '~/types'
import { useMenuStore } from '~/stores/menu'
import { useCartStore } from '~/stores/cart'
import { useReceiptStore } from '~/stores/receipt'
import { useFavoritesStore } from '~/stores/favorites'
import { usePersian } from '~/composables/usePersian'
import { storefrontApi } from '~/services/api'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import LazyImage from '~/components/ui/LazyImage.vue'

const props = defineProps<{
  product: ProductSummaryPublic
}>()

const menuStore = useMenuStore()
const cartStore = useCartStore()
const receiptStore = useReceiptStore()
const favoritesStore = useFavoritesStore()
const { toPersianDigits, formatToman } = usePersian()

const isFav = computed(() => favoritesStore.isFavorite(props.product.id))
const isFavBusy = computed(() => favoritesStore.isToggling(props.product.id))

const handleToggleFavorite = async (e: MouseEvent) => {
  e.stopPropagation()
  try {
    const added = await favoritesStore.toggleFavorite(props.product.id)
    if (favoritesStore.loaded) {
      toast.success(added ? 'به علاقه‌مندی‌ها اضافه شد' : 'از علاقه‌مندی‌ها حذف شد')
    }
  } catch (err: any) {
    toast.error(err?.message || 'خطا در به‌روزرسانی علاقه‌مندی‌ها')
  }
}

const isAvailable = computed(() => {
  return props.product.status === 'AVAILABLE'
})

const hasDiscount = computed(() => {
  return (
    props.product.is_discounted &&
    props.product.compare_at_price !== null &&
    props.product.compare_at_price > props.product.price
  )
})

const handleCardClick = () => {
  menuStore.openProductModal(props.product.slug)
}

const handleQuickAdd = async (e: MouseEvent) => {
  e.stopPropagation()
  if (!isAvailable.value) return

  try {
    const detail = await storefrontApi.catalog.getProductBySlug(props.product.slug)
    if (detail.addons.length > 0) {
      menuStore.selectedProductForModal = detail
      return
    }
    cartStore.addItem(detail, 1, [])
    receiptStore.print({
      title: detail.name,
      detail: `${toPersianDigits(1)} عدد`,
      figure: formatToman(detail.price),
      action: { label: 'مشاهده سبد', target: 'cart' },
    })
  } catch (err: any) {
    toast.error(err?.message || 'امکان افزودن محصول وجود ندارد')
  }
}
</script>

<template>
  <article
    class="group relative flex h-full flex-col justify-between rounded-2xl border border-[var(--color-border-subtle)] bg-white p-3 sm:p-4 shadow-[var(--shadow-sm)] transition-[transform,border-color,box-shadow] duration-200 ease-[var(--ease-out)]"
    :class="
      isAvailable
        ? 'fine-hover-lift hover:border-[var(--color-brand-red)] hover:shadow-[var(--shadow-md)]'
        : 'opacity-80 bg-[var(--color-surface-soft)]/60'
    "
  >
    <div>
      <div class="relative mb-3 flex items-center justify-between gap-2 min-h-6">
        <span
          v-if="!isAvailable"
          class="rounded-full bg-[var(--color-danger-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-danger)]"
        >
          ناموجود
        </span>
        <span
          v-else-if="hasDiscount"
          class="rounded-full bg-[var(--color-accent-orange-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-accent-orange-text)]"
        >
          {{ toPersianDigits(product.discount_percent) }}٪ تخفیف
        </span>
        <span
          v-else
          class="text-[11px] text-[var(--color-text-secondary)] font-medium truncate"
        >
          {{ product.category.name }}
        </span>

        <button
          type="button"
          :disabled="isFavBusy"
          :aria-pressed="isFav"
          :aria-label="isFav ? `حذف ${product.name} از علاقه‌مندی‌ها` : `افزودن ${product.name} به علاقه‌مندی‌ها`"
          @click="handleToggleFavorite"
          class="touch-target flex h-11 w-11 -my-2 -me-2 items-center justify-center rounded-full transition-[color,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-50"
          :class="
            isFav
              ? 'text-[var(--color-brand-red)] hover:bg-[var(--color-brand-red-soft)]'
              : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-soft)] hover:text-[var(--color-brand-red)]'
          "
        >
          <Heart
            :size="18"
            :stroke-width="2"
            :fill="isFav ? 'currentColor' : 'none'"
            aria-hidden="true"
          />
        </button>
      </div>

      <button
        type="button"
        @click="handleCardClick"
        class="w-full text-start focus-visible:outline-2 focus-visible:outline-[var(--color-brand-red)] rounded-xl active:scale-[0.98] transition-transform duration-150 ease-[var(--ease-out)]"
        :aria-label="`مشاهده جزئیات ${product.name}`"
      >
        <div
          class="relative mb-3.5 flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-[var(--color-surface-soft)] p-2"
        >
          <LazyImage
            :src="product.image_url || '/img/placeholder.webp'"
            :alt="product.name"
            width="300"
            height="300"
            loading="lazy"
            rounded="full"
            :img-class="`h-full w-full object-cover shadow-xs transition-transform duration-250 ease-[var(--ease-out)] ${isAvailable ? 'fine-hover-scale' : 'grayscale-[40%]'}`"
          />

          <div
            class="absolute bottom-2 end-2 flex items-center gap-1 rounded-full bg-[#141414]/90 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs"
          >
            <Clock :size="12" aria-hidden="true" class="text-[var(--color-accent-yellow)]" />
            <span>{{ toPersianDigits(product.prep_time_minutes) }} دقیقه</span>
          </div>
        </div>

        <h3
          class="text-sm sm:text-base font-bold text-[var(--color-text-primary)] transition-colors group-hover:text-[var(--color-brand-red)] line-clamp-1"
        >
          {{ product.name }}
        </h3>
        <p class="mt-1 text-xs text-[var(--color-text-secondary)] line-clamp-2 leading-relaxed min-h-[2.4rem]">
          {{ product.description }}
        </p>
      </button>
    </div>

    <div class="mt-4 pt-3 border-t border-[var(--color-border-subtle)] flex items-center justify-between gap-2">
      <div class="flex flex-col min-w-0">
        <span
          v-if="hasDiscount && product.compare_at_price"
          class="text-[11px] text-[var(--color-text-muted)] line-through"
        >
          {{ formatToman(product.compare_at_price) }}
        </span>
        <span class="text-sm sm:text-base font-bold text-[var(--color-brand-red)] truncate">
          {{ formatToman(product.price) }}
        </span>
      </div>

      <GooeyButton
        variant="primary"
        size="sm"
        :disabled="!isAvailable"
        :aria-label="isAvailable ? `افزودن ${product.name} به سبد خرید` : `${product.name} ناموجود است`"
        class="px-3 text-xs shrink-0"
        @click="handleQuickAdd"
      >
        <Plus v-if="isAvailable" :size="14" aria-hidden="true" />
        <span>{{ isAvailable ? 'افزودن' : 'ناموجود' }}</span>
      </GooeyButton>
    </div>
  </article>
</template>
