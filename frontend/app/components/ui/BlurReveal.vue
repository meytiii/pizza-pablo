<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

interface BlurRevealSegment {
  text: string
  class?: string
}

interface BlurRevealUnit {
  text: string
  segmentClass: string
  delay: number
}

const props = withDefaults(
  defineProps<{
    text?: string
    segments?: BlurRevealSegment[]
    as?: string
    delay?: number
    speedReveal?: number
    speedSegment?: number
    trigger?: boolean
    inView?: boolean
    once?: boolean
    letterSpacing?: string
  }>(),
  {
    text: '',
    segments: () => [],
    as: 'p',
    delay: 0,
    speedReveal: 1.5,
    speedSegment: 0.5,
    trigger: true,
    inView: true,
    once: true,
    letterSpacing: '',
  }
)

const emit = defineEmits<{ complete: [] }>()

const rootRef = ref<HTMLElement | null>(null)
const revealed = ref(false)
const reducedMotion = ref(false)

let observer: IntersectionObserver | null = null
let completeTimer: ReturnType<typeof setTimeout> | null = null

const staggerMs = computed(() => 30 / Math.max(props.speedReveal, 0.1))
const durationMs = computed(() => 300 / Math.max(props.speedSegment, 0.1))

const sourceSegments = computed<BlurRevealSegment[]>(() =>
  props.segments.length ? props.segments : [{ text: props.text }]
)

const plainText = computed(() =>
  sourceSegments.value
    .map((segment) => segment.text.trim())
    .filter(Boolean)
    .join(' ')
)

const units = computed<BlurRevealUnit[]>(() => {
  const list: BlurRevealUnit[] = []

  for (const segment of sourceSegments.value) {
    for (const word of segment.text.split(/\s+/).filter(Boolean)) {
      list.push({
        text: word,
        segmentClass: segment.class ?? '',
        delay: props.delay + list.length * staggerMs.value,
      })
    }
  }

  return list
})

const unitStyle = (unit: BlurRevealUnit) => ({
  '--br-delay': `${unit.delay}ms`,
  '--br-duration': `${durationMs.value}ms`,
  ...(props.letterSpacing ? { 'margin-inline-end': props.letterSpacing } : {}),
})

const disconnect = () => {
  observer?.disconnect()
  observer = null
}

const reveal = () => {
  if (revealed.value) return
  revealed.value = true

  if (completeTimer) clearTimeout(completeTimer)
  const total =
    props.delay +
    Math.max(units.value.length - 1, 0) * staggerMs.value +
    durationMs.value
  completeTimer = setTimeout(() => emit('complete'), total)
}

const conceal = () => {
  revealed.value = false
  if (completeTimer) clearTimeout(completeTimer)
  completeTimer = null
}

const observe = () => {
  disconnect()
  if (typeof window === 'undefined') return

  if (!props.inView) {
    requestAnimationFrame(reveal)
    return
  }

  const element = rootRef.value
  if (!element) return

  if (!('IntersectionObserver' in window)) {
    reveal()
    return
  }

  if (element.getBoundingClientRect().top < window.innerHeight) {
    requestAnimationFrame(reveal)
    return
  }

  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          reveal()
          if (props.once) {
            disconnect()
            break
          }
        } else if (!props.once) {
          conceal()
        }
      }
    },
    { threshold: 0.2 }
  )

  observer.observe(element)
}

watch(
  () => props.trigger,
  (active) => {
    if (active) {
      observe()
    } else {
      disconnect()
      conceal()
    }
  }
)

onMounted(() => {
  reducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!props.trigger) return
  observe()
})

onBeforeUnmount(() => {
  disconnect()
  if (completeTimer) clearTimeout(completeTimer)
  completeTimer = null
})
</script>

<template>
  <component
    :is="as"
    v-if="trigger"
    ref="rootRef"
    class="blur-reveal"
    :class="{ 'blur-reveal--revealed': revealed || reducedMotion }"
  >
    <span class="sr-only">{{ plainText }}</span>
    <template v-for="(unit, index) in units" :key="`br-${index}`">
      <span v-if="index > 0" aria-hidden="true">{{ ' ' }}</span>
      <span
        aria-hidden="true"
        class="blur-reveal__unit"
        :class="unit.segmentClass"
        :style="unitStyle(unit)"
      >{{ unit.text }}</span>
    </template>
  </component>
</template>

<style scoped>
.blur-reveal {
  --br-blur: 12px;
  --br-lift: 10px;
}

.blur-reveal__unit {
  display: inline-block;
  opacity: 0;
  filter: blur(var(--br-blur));
  transform: translateY(var(--br-lift));
  transition-property: opacity, filter, transform;
  transition-duration: var(--br-duration, 300ms);
  transition-timing-function: var(--ease-out);
  transition-delay: var(--br-delay, 0ms);
}

.blur-reveal--revealed .blur-reveal__unit {
  opacity: 1;
  filter: blur(0);
  transform: translateY(0);
}

@media (prefers-reduced-motion: reduce) {
  .blur-reveal__unit {
    filter: none;
    transform: none;
    transition-property: opacity;
    transition-duration: 180ms;
    transition-delay: 0ms;
  }
}
</style>
