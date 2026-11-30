<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    src: string
    alt?: string
    width?: number | string
    height?: number | string
    loading?: 'lazy' | 'eager'
    decoding?: 'async' | 'sync' | 'auto'
    fetchpriority?: 'high' | 'low' | 'auto'
    fallbackSrc?: string
    imgClass?: string
    rounded?: 'none' | 'md' | 'xl' | '2xl' | 'full'
    darkSkeleton?: boolean
  }>(),
  {
    alt: '',
    loading: 'lazy',
    decoding: 'async',
    fetchpriority: 'auto',
    fallbackSrc: '/img/placeholder.webp',
    imgClass: '',
    rounded: 'none',
    darkSkeleton: false,
  }
)

const imgRef = ref<HTMLImageElement | null>(null)
const currentSrc = ref(props.src || props.fallbackSrc)
const isLoaded = ref(false)
const hasFailed = ref(false)

const roundedClass = computed(() => {
  if (props.rounded === 'full') return 'rounded-full'
  if (props.rounded === '2xl') return 'rounded-2xl'
  if (props.rounded === 'xl') return 'rounded-xl'
  if (props.rounded === 'md') return 'rounded-md'
  return ''
})

watch(
  () => props.src,
  (nextSrc) => {
    const resolved = nextSrc || props.fallbackSrc
    if (resolved === currentSrc.value && isLoaded.value) return
    currentSrc.value = resolved
    hasFailed.value = false
    isLoaded.value = false
  }
)

onMounted(() => {
  const el = imgRef.value
  if (el && el.complete && el.naturalWidth > 0) {
    isLoaded.value = true
  }
})

const handleLoad = () => {
  isLoaded.value = true
}

const handleError = () => {
  if (!hasFailed.value && currentSrc.value !== props.fallbackSrc) {
    hasFailed.value = true
    currentSrc.value = props.fallbackSrc
    return
  }
  isLoaded.value = true
}
</script>

<template>
  <div class="relative h-full w-full overflow-hidden" :class="roundedClass">
    <div
      v-if="!isLoaded"
      aria-hidden="true"
      class="absolute inset-0 skeleton-shimmer"
      :class="[roundedClass, darkSkeleton ? 'skeleton-shimmer--dark' : '']"
    />
    <img
      ref="imgRef"
      :src="currentSrc"
      :alt="alt"
      :width="width"
      :height="height"
      :loading="loading"
      :decoding="decoding"
      :fetchpriority="fetchpriority"
      :class="[
        imgClass,
        roundedClass,
        'transition-[opacity,transform] duration-250 ease-[var(--ease-out)]',
        isLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.98]',
      ]"
      @load="handleLoad"
      @error="handleError"
    />
  </div>
</template>
