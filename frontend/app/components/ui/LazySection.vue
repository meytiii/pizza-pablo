<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    rootMargin?: string
    minHeight?: string
  }>(),
  {
    rootMargin: '220px 0px',
    minHeight: '120px',
  }
)

const containerRef = ref<HTMLElement | null>(null)
const isVisible = ref(false)
let observer: IntersectionObserver | null = null

onMounted(() => {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
    isVisible.value = true
    return
  }

  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          isVisible.value = true
          observer?.disconnect()
          observer = null
          break
        }
      }
    },
    { rootMargin: props.rootMargin, threshold: 0.01 }
  )

  if (containerRef.value) {
    observer.observe(containerRef.value)
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div ref="containerRef" :style="!isVisible ? { minHeight } : undefined">
    <Transition
      appear
      enter-active-class="transition-[opacity,transform] duration-250 ease-[var(--ease-out)]"
      enter-from-class="opacity-0 translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
    >
      <div v-if="isVisible">
        <slot />
      </div>
    </Transition>
    <div v-if="!isVisible">
      <slot name="fallback" />
    </div>
  </div>
</template>
