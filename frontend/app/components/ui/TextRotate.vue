<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

type SplitBy = 'characters' | 'words'
type StaggerFrom = 'first' | 'last' | 'center' | 'random' | number
type Phase = 'enter' | 'rest' | 'exit'

interface TextRotateProps {
  texts: string[]
  rotationInterval?: number
  initialY?: string
  exitY?: string
  staggerFrom?: StaggerFrom
  staggerDuration?: number
  splitBy?: SplitBy
  loop?: boolean
  auto?: boolean
  mainClass?: string
  splitLevelClass?: string
  elementLevelClass?: string
}

const props = withDefaults(defineProps<TextRotateProps>(), {
  rotationInterval: 2600,
  initialY: '115%',
  exitY: '-125%',
  staggerFrom: 'last',
  staggerDuration: 0.045,
  splitBy: 'words',
  loop: true,
  auto: true,
  mainClass: '',
  splitLevelClass: '',
  elementLevelClass: '',
})

const emit = defineEmits<{ next: [index: number] }>()

const enterMs = 480
const exitMs = 300
const settleMs = 24

const activeIndex = ref(0)
const phase = ref<Phase>('rest')
const reducedMotion = ref(false)
const rotating = ref(false)
const randomAnchor = ref(0)
const measureRef = ref<HTMLElement | null>(null)
const pillWidth = ref(0)
const measureIndex = ref(0)

let rotationTimer: ReturnType<typeof setTimeout> | null = null
let stepTimer: ReturnType<typeof setTimeout> | null = null
let measureCleanup: (() => void) | null = null

const splitGlyphs = (word: string): string[] => {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('fa', { granularity: 'grapheme' })
    return Array.from(segmenter.segment(word), (part) => part.segment)
  }
  return Array.from(word)
}

const staggerDelay = (index: number, total: number): number => {
  if (reducedMotion.value) return 0
  const step = props.staggerDuration * 1000
  const from = props.staggerFrom
  if (from === 'first') return index * step
  if (from === 'last') return Math.max(total - 1 - index, 0) * step
  if (from === 'center') return Math.abs(Math.floor(total / 2) - index) * step
  if (from === 'random') return Math.abs(randomAnchor.value - index) * step
  return Math.abs(from - index) * step
}

const words = computed(() => {
  const source = props.texts[activeIndex.value] ?? ''
  const raw = source.split(' ')
  const glyphSets = raw.map((word) =>
    props.splitBy === 'characters' ? splitGlyphs(word) : [word]
  )
  const total = glyphSets.reduce((sum, set) => sum + set.length, 0)
  let offset = 0

  return raw.map((word, wordIndex) => {
    const glyphs = glyphSets[wordIndex] ?? [word]
    const delay = staggerDelay(offset, total)
    offset += glyphs.length
    return { word, glyphs, delay }
  })
})

const maxDelay = computed(() =>
  words.value.reduce((peak, word) => Math.max(peak, word.delay), 0)
)

const glyphStyle = (delay: number) => {
  if (reducedMotion.value) {
    return { transform: 'none', opacity: '1', transitionDuration: '0ms' }
  }

  const resting = phase.value === 'rest'
  return {
    transform: resting
      ? 'translateY(0)'
      : `translateY(${phase.value === 'exit' ? props.exitY : props.initialY})`,
    opacity: resting ? '1' : '0',
    transitionDelay: `${delay}ms`,
    transitionDuration: `${phase.value === 'exit' ? exitMs : enterMs}ms`,
  }
}

const containerStyle = computed(() =>
  pillWidth.value > 0 ? { width: `${pillWidth.value + 4}px` } : undefined
)

const readWidth = (): number => {
  const element = measureRef.value
  return element ? element.offsetWidth : 0
}

const measure = () => {
  const width = readWidth()
  if (width > 0) pillWidth.value = width
}

const targetIndex = (direction: 1 | -1): number => {
  const last = props.texts.length - 1
  if (direction === 1) {
    return activeIndex.value >= last
      ? props.loop
        ? 0
        : last
      : activeIndex.value + 1
  }
  return activeIndex.value <= 0
    ? props.loop
      ? last
      : 0
    : activeIndex.value - 1
}

const stopTimers = () => {
  if (rotationTimer) clearTimeout(rotationTimer)
  if (stepTimer) clearTimeout(stepTimer)
  rotationTimer = null
  stepTimer = null
}

const scheduleRotation = () => {
  if (!props.auto || props.texts.length < 2) return
  if (rotationTimer) clearTimeout(rotationTimer)
  rotationTimer = setTimeout(() => rotate(1), props.rotationInterval)
}

const adoptIndex = (index: number) => {
  activeIndex.value = index
  measureIndex.value = index
  randomAnchor.value = Math.floor(Math.random() * Math.max(props.texts.length, 1))
  emit('next', index)
}

const rotate = async (direction: 1 | -1) => {
  if (rotating.value || props.texts.length < 2) return

  const target = targetIndex(direction)
  if (target === activeIndex.value) {
    scheduleRotation()
    return
  }

  if (reducedMotion.value) {
    measureIndex.value = target
    await nextTick()
    const targetWidth = readWidth()
    adoptIndex(target)
    pillWidth.value = targetWidth
    scheduleRotation()
    return
  }

  if (rotationTimer) clearTimeout(rotationTimer)
  rotating.value = true
  measureIndex.value = target
  await nextTick()
  const targetWidth = readWidth()
  pillWidth.value = Math.max(pillWidth.value, targetWidth)
  phase.value = 'exit'
  stepTimer = setTimeout(() => {
    adoptIndex(target)
    pillWidth.value = targetWidth
    phase.value = 'enter'
    stepTimer = setTimeout(() => {
      phase.value = 'rest'
      rotating.value = false
      scheduleRotation()
    }, settleMs)
  }, exitMs + maxDelay.value + 40)
}

const jumpTo = async (index: number) => {
  if (rotating.value) return
  const clamped = Math.max(0, Math.min(index, props.texts.length - 1))
  if (clamped === activeIndex.value) return
  measureIndex.value = clamped
  await nextTick()
  const width = readWidth()
  adoptIndex(clamped)
  pillWidth.value = width
}

watch([activeIndex, () => props.texts], () => {
  if (typeof window === 'undefined') return
  requestAnimationFrame(measure)
})

watch(
  () => props.texts,
  () => {
    if (activeIndex.value > props.texts.length - 1) activeIndex.value = 0
    scheduleRotation()
  }
)

onMounted(() => {
  reducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  measure()

  const remeasure = () => {
    if (!rotating.value) measure()
  }
  window.addEventListener('resize', remeasure)
  document.fonts?.ready.then(remeasure).catch(() => undefined)

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' && measureRef.value
      ? new ResizeObserver(remeasure)
      : null
  if (resizeObserver && measureRef.value) resizeObserver.observe(measureRef.value)

  measureCleanup = () => {
    window.removeEventListener('resize', remeasure)
    resizeObserver?.disconnect()
  }
  scheduleRotation()
})

onBeforeUnmount(() => {
  stopTimers()
  measureCleanup?.()
})

defineExpose({
  next: () => rotate(1),
  previous: () => rotate(-1),
  jumpTo,
  reset: () => jumpTo(0),
})
</script>

<template>
  <span class="relative inline-flex align-middle">
    <span class="sr-only">{{ texts[activeIndex] }}</span>

    <span
      ref="measureRef"
      class="pointer-events-none absolute start-0 top-0 inline-flex items-center whitespace-pre opacity-0"
      style="width: max-content"
      :class="mainClass"
      aria-hidden="true"
    >
      {{ texts[measureIndex] }}
    </span>

    <span
      class="relative inline-flex items-center overflow-hidden transition-[width] duration-500 ease-[var(--ease-out)]"
      :class="mainClass"
      :style="containerStyle"
      aria-hidden="true"
    >
      <span class="relative flex flex-nowrap items-center whitespace-nowrap" :class="splitLevelClass">
        <template v-for="(word, wordIndex) in words" :key="`${activeIndex}-${wordIndex}`">
          <span class="inline-flex overflow-hidden" :class="splitLevelClass">
            <span
              v-for="(glyph, glyphIndex) in word.glyphs"
              :key="glyphIndex"
              class="inline-block transition-[transform,opacity] ease-[var(--ease-out)] will-change-transform"
              :class="elementLevelClass"
              :style="glyphStyle(word.delay)"
            >
              {{ glyph }}
            </span>
          </span>
          <span
            v-if="wordIndex !== words.length - 1"
            class="whitespace-pre"
          >{{ ' ' }}</span>
        </template>
      </span>
    </span>
  </span>
</template>
