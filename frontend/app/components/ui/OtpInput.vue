<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePersian } from '~/composables/usePersian'

type Phase = 'idle' | 'filling' | 'checking' | 'ok' | 'error'

interface DigitAnim {
  i: number
  prev: string
  next: string
  delay: number
}

interface WireSegment {
  axis: 'x' | 'y'
  row: number
  col: number
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    length?: number
    invalid?: boolean
    checking?: boolean
    disabled?: boolean
    autofocus?: boolean
    ariaLabel?: string
  }>(),
  {
    length: 6,
    invalid: false,
    checking: false,
    disabled: false,
    autofocus: true,
    ariaLabel: 'کد تایید',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  complete: [value: string]
}>()

defineOptions({ inheritAttrs: false })

const { toPersianDigits, toEnglishDigits } = usePersian()

const GAP_X = 0.62
const GAP_Y = 0.38
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'
const MOTES = 16
const SETTLE_MS = 320

const total = computed(() => Math.max(2, props.length))
const gridCols = computed(() => Math.ceil(total.value / 2))
const busy = computed(() => phase.value === 'checking' || phase.value === 'ok')

const cellExists = (row: number, col: number) => 2 * col + row < total.value

const wirePlan = computed<WireSegment[]>(() => {
  const plan: WireSegment[] = []
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < gridCols.value - 1; col += 1) {
      if (cellExists(row, col) && cellExists(row, col + 1)) plan.push({ axis: 'x', row, col })
    }
  }
  for (let col = 0; col < gridCols.value; col += 1) {
    if (cellExists(0, col) && cellExists(1, col)) plan.push({ axis: 'y', row: 0, col })
  }
  return plan
})

const slots = ref<string[]>(Array.from({ length: total.value }, () => ''))
const phase = ref<Phase>('idle')
const wired = ref(false)
const status = ref('')
const reduced = ref(false)

const wrapEl = ref<HTMLDivElement | null>(null)
const burstEl = ref<HTMLDivElement | null>(null)

const slotEls: (HTMLLabelElement | null)[] = []
const inputEls: (HTMLInputElement | null)[] = []
const winEls: (HTMLSpanElement | null)[] = []
const digitEls: (HTMLSpanElement | null)[] = []
const glowEls: (HTMLSpanElement | null)[] = []
const sparkEls: (SVGSVGElement | null)[] = []
const arcEls: (SVGRectElement | null)[] = []
const wireEls: (HTMLSpanElement | null)[] = []

const pending: DigitAnim[] = []
const timers = new Set<number>()
let runId = 0
let completedFor = ''
let redirecting = false

const round = (value: number) => Math.round(value * 100) / 100

const setPhase = (value: Phase) => {
  if (phase.value === 'ok' && value !== 'ok') return
  phase.value = value
}

const play = (
  el: Element | null | undefined,
  frames: Keyframe[],
  options: KeyframeAnimationOptions
): Animation | null => {
  if (!el) return null
  return el.animate(frames, options)
}

const stopAnimations = () => {
  const elements: (Element | null)[] = [
    ...slotEls,
    ...winEls,
    ...digitEls,
    ...glowEls,
    ...sparkEls,
    ...arcEls,
    ...wireEls,
  ]
  if (burstEl.value) elements.push(...Array.from(burstEl.value.children))
  elements.forEach(el => el?.getAnimations().forEach(animation => animation.cancel()))
  winEls.forEach(win => win?.querySelectorAll('.qo-ghost').forEach(ghost => ghost.remove()))
}

const later = (fn: () => void, ms: number) => {
  const id = window.setTimeout(fn, ms)
  timers.add(id)
  return id
}

const wait = (ms: number) =>
  new Promise<void>(resolve => {
    later(resolve, ms)
  })

const say = (message: string) => {
  status.value = ''
  requestAnimationFrame(() => {
    status.value = message
  })
}

const bindSlot = (el: unknown, index: number) => {
  slotEls[index] = el as HTMLLabelElement | null
}
const bindInput = (el: unknown, index: number) => {
  inputEls[index] = el as HTMLInputElement | null
}
const bindWin = (el: unknown, index: number) => {
  winEls[index] = el as HTMLSpanElement | null
}
const bindDigit = (el: unknown, index: number) => {
  digitEls[index] = el as HTMLSpanElement | null
}
const bindGlow = (el: unknown, index: number) => {
  glowEls[index] = el as HTMLSpanElement | null
}
const bindSpark = (el: unknown, index: number) => {
  sparkEls[index] = el as SVGSVGElement | null
}
const bindArc = (el: unknown, index: number) => {
  arcEls[index] = el as SVGRectElement | null
}
const bindWire = (el: unknown, index: number) => {
  wireEls[index] = el as HTMLSpanElement | null
}

const normalize = (value: string): string[] => {
  const chars = toEnglishDigits(value)
    .replace(/\D/g, '')
    .slice(0, total.value)
    .split('')
  return Array.from({ length: total.value }, (_, index) => chars[index] ?? '')
}

const focusSlot = (index: number) => {
  const target = inputEls[Math.min(Math.max(index, 0), total.value - 1)]
  if (!target) return
  target.focus({ preventScroll: true })
  target.select()
}

const firstEmpty = () => {
  const index = slots.value.findIndex(digit => !digit)
  return index === -1 ? total.value - 1 : index
}

const charge = (index: number, delay = 0, duration = 700) => {
  play(arcEls[index], [{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], {
    duration,
    delay,
    easing: EASE_OUT,
  })
  play(
    sparkEls[index],
    [
      { opacity: 0, offset: 0 },
      { opacity: 1, offset: 0.1 },
      { opacity: 1, offset: 0.78 },
      { opacity: 0, offset: 1 },
    ],
    { duration: duration + 60, delay, easing: 'linear' }
  )
}

const commit = (next: string[], anims: DigitAnim[]) => {
  pending.push(...anims)
  slots.value = next
  emit('update:modelValue', next.join(''))
  if (!next.every(Boolean)) completedFor = ''
}

const scheduleComplete = () => {
  later(
    () => {
      if (!slots.value.every(Boolean)) return
      if (phase.value === 'checking' || phase.value === 'ok') return
      const value = slots.value.join('')
      if (value === completedFor) return
      completedFor = value
      emit('complete', value)
    },
    reduced.value ? 0 : SETTLE_MS
  )
}

const leaveError = () => {
  if (phase.value !== 'error') return false
  completedFor = ''
  commit(Array.from({ length: total.value }, () => ''), [])
  setPhase('filling')
  return true
}

const distribute = (input: string, from: number) => {
  const chars = input.slice(0, total.value).split('')
  const start = chars.length >= total.value ? 0 : from
  const next = [...slots.value]
  const anims: DigitAnim[] = []
  let cursor = start
  for (const char of chars) {
    if (cursor >= total.value) break
    anims.push({ i: cursor, prev: next[cursor] ?? '', next: char, delay: (cursor - start) * 55 })
    next[cursor] = char
    cursor += 1
  }
  commit(next, anims)
  setPhase('filling')
  focusSlot(Math.min(cursor, total.value - 1))
  scheduleComplete()
}

const clearAt = (index: number) => {
  const previous = slots.value[index]
  if (!previous) return
  commit(
    slots.value.map((digit, position) => (position === index ? '' : digit)),
    [{ i: index, prev: previous, next: '', delay: 0 }]
  )
}

const handleInput = (index: number, event: Event) => {
  const target = event.target as HTMLInputElement
  const raw = toEnglishDigits(target.value)
  const wasError = leaveError()
  const previous = wasError ? '' : slots.value[index] ?? ''
  const typed = raw.replace(/\D/g, '')
  target.value = toPersianDigits(slots.value[index] ?? '')

  if (!typed) {
    if (previous) {
      commit(
        slots.value.map((digit, position) => (position === index ? '' : digit)),
        [{ i: index, prev: previous, next: '', delay: 0 }]
      )
    }
    setPhase('filling')
    return
  }

  let char = typed
  if (previous && typed.length === previous.length + 1) {
    char = typed.startsWith(previous) ? typed.slice(previous.length) : typed.slice(0, 1)
  }

  if (char.length > 1) {
    distribute(char, wasError ? 0 : index)
    return
  }

  const at = wasError ? 0 : index
  const next = slots.value.map((digit, position) => (position === at ? char : digit))
  commit(next, [{ i: at, prev: wasError ? '' : previous, next: char, delay: 0 }])
  setPhase('filling')

  if (at < total.value - 1) {
    const after = next.findIndex((digit, position) => position > at && !digit)
    const before = next.findIndex(digit => !digit)
    focusSlot(after !== -1 ? after : before !== -1 ? before : at + 1)
  }

  scheduleComplete()
}

const handleKeydown = (index: number, event: KeyboardEvent) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return

  if (event.key === 'Backspace') {
    event.preventDefault()
    if (leaveError()) {
      focusSlot(0)
      return
    }
    if (slots.value[index]) {
      clearAt(index)
    } else if (index > 0) {
      clearAt(index - 1)
      focusSlot(index - 1)
    }
    setPhase('filling')
    return
  }

  if (event.key === 'Delete') {
    event.preventDefault()
    if (leaveError()) {
      focusSlot(0)
      return
    }
    clearAt(index)
    return
  }

  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    focusSlot(index - 1)
    return
  }

  if (event.key === 'ArrowRight') {
    event.preventDefault()
    focusSlot(index + 1)
    return
  }

  if (event.key === 'Home') {
    event.preventDefault()
    focusSlot(0)
    return
  }

  if (event.key === 'End') {
    event.preventDefault()
    focusSlot(firstEmpty())
  }
}

const handlePaste = (index: number, event: ClipboardEvent) => {
  const only = toEnglishDigits(event.clipboardData?.getData('text') ?? '').replace(/\D/g, '')
  if (!only) return
  event.preventDefault()
  const wasError = leaveError()
  distribute(only, wasError ? 0 : index)
}

const handleFocus = (index: number) => {
  inputEls[index]?.select()
  const target = firstEmpty()
  if (redirecting || slots.value.every(Boolean) || index <= target) return
  redirecting = true
  focusSlot(target)
  requestAnimationFrame(() => {
    redirecting = false
  })
}

const runDigitAnims = () => {
  const queue = pending.splice(0, pending.length)
  if (reduced.value) return
  for (const { i, prev, next, delay } of queue) {
    const win = winEls[i]
    const digit = digitEls[i]
    if (prev && win && digit) {
      const ghost = digit.cloneNode(false) as HTMLSpanElement
      ghost.classList.add('qo-ghost')
      ghost.textContent = toPersianDigits(prev)
      win.appendChild(ghost)
      const out = ghost.animate(
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(0.7)', opacity: 0 },
        ],
        { duration: 200, delay, easing: EASE_IN, fill: 'backwards' }
      )
      const drop = () => ghost.remove()
      out.finished.then(drop, drop)
    }
    if (!next) continue
    play(
      digit,
      [
        { transform: 'scale(1.35)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 360, delay, easing: EASE_OUT, fill: 'backwards' }
    )
    play(
      glowEls[i],
      [
        { transform: 'scale(0.88)', opacity: 0 },
        { transform: 'scale(1.04)', opacity: 0.85, offset: 0.42 },
        { transform: 'scale(1.2)', opacity: 0 },
      ],
      { duration: 640, delay: delay + 30, easing: EASE_OUT }
    )
    charge(i, delay)
  }
}

watch(slots, runDigitAnims, { flush: 'post' })

watch(
  () => props.modelValue,
  value => {
    const next = normalize(value)
    if (next.join('') === slots.value.join('')) return
    const anims: DigitAnim[] = []
    next.forEach((digit, index) => {
      const previous = slots.value[index] ?? ''
      if (previous !== digit) anims.push({ i: index, prev: previous, next: digit, delay: index * 45 })
    })
    commit(next, anims)
  }
)

watch(
  () => props.invalid,
  value => {
    if (value) {
      setPhase('error')
      requestAnimationFrame(() => focusSlot(0))
      return
    }
    if (phase.value === 'error') setPhase('filling')
  }
)

watch(
  () => props.checking,
  value => {
    if (value) {
      if (phase.value !== 'ok') setPhase('checking')
      return
    }
    if (phase.value === 'checking') setPhase('filling')
  }
)

interface SlotGeometry {
  el: HTMLLabelElement
  deltaX: number
  deltaY: number
  centerX: number
  centerY: number
}

interface WireGeometry {
  axis: 'x' | 'y'
  x: number
  y: number
  width: number
  height: number
  origin: string
}

const measure = () => {
  const wrap = wrapEl.value
  if (!wrap) return null
  const els = slotEls.filter((el): el is HTMLLabelElement => Boolean(el))
  if (els.length !== total.value) return null
  const rects = els.map(el => el.getBoundingClientRect())
  const first = rects[0]
  const last = rects[rects.length - 1]
  if (!first || !last) return null

  const width = first.width
  const height = first.height
  const gapX = width * GAP_X
  const gapY = width * GAP_Y
  const centerX = (first.left + last.right) / 2
  const centerY = first.top + height / 2
  const cols = gridCols.value
  const columnX = (col: number) => centerX + (col - (cols - 1) / 2) * (width + gapX)
  const topRowY = centerY - (height + gapY) / 2
  const bottomRowY = centerY + (height + gapY) / 2
  const rowY = (row: number) => (row === 0 ? topRowY : bottomRowY)
  const thickness = 3

  const slots: SlotGeometry[] = []
  els.forEach((el, index) => {
    const rect = rects[index]
    if (!rect) return
    slots.push({
      el,
      deltaX: round(columnX(Math.floor(index / 2)) - (rect.left + rect.width / 2)),
      deltaY: round(rowY(index % 2) - (rect.top + rect.height / 2)),
      centerX: round(centerX - (rect.left + rect.width / 2)),
      centerY: round(centerY - (rect.top + rect.height / 2)),
    })
  })

  const segments: WireGeometry[] = []
  wirePlan.value.forEach(segment => {
    if (segment.axis === 'x') {
      segments.push({
        axis: 'x',
        x: columnX(segment.col) + width / 2,
        y: rowY(segment.row),
        width: gapX,
        height: thickness,
        origin: 'left center',
      })
      return
    }
    segments.push({
      axis: 'y',
      x: columnX(segment.col),
      y: topRowY + height / 2,
      width: thickness,
      height: gapY,
      origin: 'center top',
    })
  })

  return { box: wrap.getBoundingClientRect(), slots, segments }
}

const placeWire = (el: HTMLSpanElement | null | undefined, wire: WireGeometry, box: DOMRect) => {
  if (!el) return
  el.style.insetInlineStart = `${round(wire.x - box.left)}px`
  el.style.top = `${round(wire.y - box.top)}px`
  el.style.width = `${round(wire.width)}px`
  el.style.height = `${round(wire.height)}px`
  el.style.transformOrigin = wire.origin
}

const drawWire = (el: HTMLSpanElement | null | undefined, axis: 'x' | 'y', delay: number) =>
  play(
    el,
    [
      { opacity: 1, transform: axis === 'x' ? 'scaleX(0)' : 'scaleY(0)' },
      { opacity: 1, transform: axis === 'x' ? 'scaleX(1)' : 'scaleY(1)' },
    ],
    { duration: 320, delay, easing: EASE_OUT, fill: 'both' }
  )

const fold = async (token: number) => {
  const geometry = measure()
  if (!geometry) return

  geometry.segments.forEach((wire, index) => placeWire(wireEls[index], wire, geometry.box))

  geometry.slots.forEach((slot, index) => {
    play(
      slot.el,
      [
        { transform: 'translate3d(0, 0, 0) scale(1)' },
        {
          transform: `translate3d(${round(slot.deltaX * 0.55)}px, ${round(slot.deltaY * 0.55)}px, 0) scale(0.96)`,
          offset: 0.5,
        },
        { transform: `translate3d(${slot.deltaX}px, ${slot.deltaY}px, 0) scale(1)` },
      ],
      { duration: 520, delay: index * 26, easing: EASE_OUT, fill: 'forwards' }
    )
  })

  await wait(580)
  if (token !== runId) return

  geometry.slots.forEach((_, index) => charge(index, index * 45, 620))

  let horizontal = 0
  let vertical = 0
  geometry.segments.forEach((wire, index) => {
    if (wire.axis === 'x') {
      drawWire(wireEls[index], 'x', horizontal * 55)
      horizontal += 1
      return
    }
    drawWire(wireEls[index], 'y', 55 + vertical * 50)
    vertical += 1
  })

  await wait(520)
  if (token !== runId) return

  wired.value = true
  glowEls.forEach(el =>
    play(
      el,
      [
        { transform: 'scale(0.9)', opacity: 0 },
        { transform: 'scale(1.15)', opacity: 0.9, offset: 0.4 },
        { transform: 'scale(1.35)', opacity: 0 },
      ],
      { duration: 460, easing: EASE_OUT }
    )
  )

  await wait(400)
  if (token !== runId) return

  geometry.slots.forEach((slot, index) => {
    const midX = round((slot.deltaX + slot.centerX) / 2)
    const midY = round((slot.deltaY + slot.centerY) / 2)
    play(
      slot.el,
      [
        { transform: `translate3d(${slot.deltaX}px, ${slot.deltaY}px, 0) scale(1)`, opacity: 1 },
        { transform: `translate3d(${midX}px, ${midY}px, 0) scale(0.74)`, opacity: 1, offset: 0.55 },
        { transform: `translate3d(${slot.centerX}px, ${slot.centerY}px, 0) scale(0.3)`, opacity: 0 },
      ],
      { duration: 400, delay: index * 16, easing: EASE_OUT, fill: 'forwards' }
    )
  })

  winEls.forEach(el =>
    play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'linear', fill: 'forwards' })
  )

  geometry.segments.forEach((wire, index) =>
    play(
      wireEls[index],
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: wire.axis === 'x' ? 'scaleX(0.2)' : 'scaleY(0.2)' },
      ],
      { duration: 280, easing: EASE_OUT, fill: 'forwards' }
    )
  )

  await wait(360)
}

const throwMotes = () => {
  const burst = burstEl.value
  if (!burst) return
  for (let index = 0; index < MOTES; index += 1) {
    const mote = document.createElement('span')
    mote.className = 'qo-mote'
    if (index % 3 === 0) mote.classList.add('qo-mote--sm')
    if (index % 5 === 0) mote.classList.add('qo-mote--lg')
    if (index % 4 === 1) mote.classList.add('qo-mote--pale')
    burst.appendChild(mote)
    const angle = (index / MOTES) * Math.PI * 2 + (Math.random() - 0.5) * 0.55
    const distance = 58 + Math.random() * 68
    const at = (ratio: number, drop: number) =>
      `translate(${round(Math.cos(angle) * distance * ratio)}px, ${round(Math.sin(angle) * distance * ratio + drop)}px)`
    const animation = play(
      mote,
      [
        { transform: 'translate(0, 0) scale(0.2)', opacity: 0, offset: 0 },
        { transform: `${at(0.36, 0)} scale(1)`, opacity: 1, offset: 0.2 },
        { transform: `${at(0.72, 8)} scale(0.9)`, opacity: 0.95, offset: 0.58 },
        { transform: `${at(1, 16)} scale(0.4)`, opacity: 0, offset: 1 },
      ],
      {
        duration: 1000 + Math.random() * 400,
        delay: 50 + Math.random() * 120,
        easing: EASE_OUT,
      }
    )
    const drop = () => mote.remove()
    if (animation) animation.finished.then(drop, drop)
    else drop()
  }
}

const celebrate = async () => {
  if (phase.value === 'ok') return
  const token = ++runId

  if (reduced.value) {
    phase.value = 'ok'
    say('کد تایید شد')
    return
  }

  phase.value = 'checking'
  await fold(token)
  if (token !== runId) return

  phase.value = 'ok'
  say('کد تایید شد')
  throwMotes()
  await wait(360)
}

const reset = (refocus = false) => {
  runId += 1
  timers.forEach(timer => window.clearTimeout(timer))
  timers.clear()
  stopAnimations()
  pending.splice(0, pending.length)
  burstEl.value?.replaceChildren()
  completedFor = ''
  slots.value = Array.from({ length: total.value }, () => '')
  wired.value = false
  phase.value = 'idle'
  status.value = ''
  if (refocus) requestAnimationFrame(() => focusSlot(0))
}

const focusFirst = () => focusSlot(0)
const focusLast = () => focusSlot(total.value - 1)

defineExpose({ focusFirst, focusLast, celebrate, reset })

let mediaQuery: MediaQueryList | null = null
const syncReducedMotion = (event: MediaQueryListEvent | MediaQueryList) => {
  reduced.value = event.matches
}

onMounted(() => {
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reduced.value = mediaQuery.matches
  mediaQuery.addEventListener('change', syncReducedMotion)
  if (props.autofocus) requestAnimationFrame(focusFirst)
})

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', syncReducedMotion)
  runId += 1
  timers.forEach(timer => window.clearTimeout(timer))
  stopAnimations()
})
</script>

<template>
  <div
    class="qo"
    :data-state="phase"
    :data-wired="wired ? '' : undefined"
    :data-reduced="reduced ? '' : undefined"
  >
    <div ref="wrapEl" class="qo-wrap">
      <div class="qo-wire" aria-hidden="true">
        <span v-for="(segment, index) in wirePlan" :key="index" :ref="el => bindWire(el, index)" class="qo-bar" />
      </div>

      <div
        v-bind="$attrs"
        dir="ltr"
        role="group"
        :aria-label="ariaLabel"
        class="qo-code"
      >
        <label
          v-for="(digit, index) in slots"
          :key="index"
          :ref="el => bindSlot(el, index)"
          class="qo-slot"
          :data-filled="digit ? '' : undefined"
        >
          <span class="sr-only">رقم {{ toPersianDigits(index + 1) }} از {{ toPersianDigits(total) }}</span>
          <input
            :ref="el => bindInput(el, index)"
            class="qo-input field-inset"
            type="text"
            inputmode="numeric"
            pattern="[0-9۰-۹]*"
            :maxlength="total"
            :autocomplete="index === 0 ? 'one-time-code' : 'off'"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            enterkeyhint="done"
            :value="toPersianDigits(digit)"
            :disabled="disabled || busy"
            :aria-label="`رقم ${toPersianDigits(index + 1)}`"
            :aria-invalid="phase === 'error' ? true : undefined"
            @input="handleInput(index, $event)"
            @keydown="handleKeydown(index, $event)"
            @paste="handlePaste(index, $event)"
            @focus="handleFocus(index)"
          />
          <span :ref="el => bindWin(el, index)" class="qo-win" aria-hidden="true">
            <span :ref="el => bindDigit(el, index)" class="qo-digit">{{ toPersianDigits(digit) }}</span>
          </span>
          <span :ref="el => bindGlow(el, index)" class="qo-glow" aria-hidden="true" />
          <svg
            :ref="el => bindSpark(el, index)"
            class="qo-spark"
            viewBox="0 0 64 64"
            aria-hidden="true"
            focusable="false"
          >
            <rect
              :ref="el => bindArc(el, index)"
              class="qo-arc"
              x="1"
              y="1"
              width="62"
              height="62"
              rx="15"
              pathLength="1"
              stroke-linecap="round"
            />
          </svg>
        </label>
      </div>

      <div class="qo-seal" aria-hidden="true">
        <span class="qo-ring" />
        <span class="qo-ring qo-ring--wide" />
        <span class="qo-tile">
          <span class="qo-sheen" />
          <svg viewBox="0 0 40 40" fill="none" focusable="false">
            <path
              class="qo-check"
              d="M11 20.5 L17.5 27 L29 15"
              pathLength="1"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
      </div>

      <div ref="burstEl" class="qo-burst" aria-hidden="true" />
    </div>

    <p class="sr-only" role="status" aria-live="polite">{{ status }}</p>
  </div>
</template>

<style>
.qo {
  --qo-ease: var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
  --qo-slot-w: clamp(34px, 11.5vw, 52px);
  --qo-gap: clamp(5px, 1.6vw, 10px);
  --qo-clear: calc(var(--qo-slot-w) * 0.69 + 4px);
  --qo-sunk: var(--color-surface-soft);
  --qo-text: var(--color-text-primary);
  --qo-line: var(--color-border-subtle);
  --qo-focus-bg: var(--color-brand-red-soft);
  --qo-focus-edge: var(--color-brand-red);
  --qo-focus-ring: color-mix(in srgb, var(--color-brand-red) 14%, transparent);
  --qo-charge: var(--color-accent-orange);
  --qo-charge-lift: color-mix(in srgb, var(--color-accent-orange) 55%, white);
  --qo-charge-glow: color-mix(in srgb, var(--color-accent-orange) 30%, transparent);
  --qo-charge-haze: color-mix(in srgb, var(--color-accent-orange) 18%, transparent);
  --qo-check-bg: var(--color-accent-orange-soft);
  --qo-ok: var(--color-success);
  --qo-ok-lift: var(--color-brand-success);
  --qo-ok-slot: var(--color-success-bg);
  --qo-ok-glow: color-mix(in srgb, var(--color-success) 26%, transparent);
  --qo-ok-haze: color-mix(in srgb, var(--color-success) 30%, transparent);
  --qo-bad: var(--color-danger);
  --qo-bad-bg: var(--color-danger-bg);
  --qo-bad-edge: color-mix(in srgb, var(--color-danger) 70%, transparent);
  position: relative;
  isolation: isolate;
  font-family: var(--font-sans);
}

.qo *,
.qo *::before,
.qo *::after {
  box-sizing: border-box;
}

.qo-wrap {
  position: relative;
  padding-block: var(--qo-clear);
}

.qo-code {
  position: relative;
  z-index: 2;
  display: flex;
  justify-content: center;
  gap: var(--qo-gap);
}

.qo-slot {
  position: relative;
  width: var(--qo-slot-w);
  aspect-ratio: 1;
  border-radius: 14px;
  background: var(--qo-sunk);
  box-shadow: inset 0 0 0 1px var(--qo-line);
  cursor: text;
  transition:
    box-shadow 0.26s var(--qo-ease),
    background-color 0.26s var(--qo-ease);
}

.qo-slot:focus-within {
  background: var(--qo-focus-bg);
  box-shadow:
    inset 0 0 0 1.6px var(--qo-focus-edge),
    0 0 0 5px var(--qo-focus-ring);
}

.qo-input {
  position: absolute;
  inset: 0;
  z-index: 3;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: transparent;
  font: inherit;
  font-size: clamp(17px, 5.2vw, 22px);
  font-weight: 700;
  color: transparent;
  caret-color: transparent;
  text-align: center;
  outline: none;
  -webkit-tap-highlight-color: transparent;
}

.qo-input::selection {
  background: transparent;
}

.qo-input:disabled {
  cursor: default;
}

.qo[data-state="ok"] .qo-input {
  display: none;
}

.qo-win {
  position: absolute;
  inset: 0;
  z-index: 2;
  overflow: hidden;
  border-radius: inherit;
  contain: paint;
}

.qo-digit {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: clamp(17px, 5.2vw, 22px);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--qo-text);
  transition: color 0.3s var(--qo-ease);
}

.qo-slot:focus-within:not([data-filled]) .qo-win::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 30%;
  width: 2px;
  height: 40%;
  margin-left: -1px;
  border-radius: 2px;
  background: var(--qo-focus-edge);
  animation: qo-blink 1.1s steps(1, end) infinite;
}

@keyframes qo-blink {
  0%,
  55% {
    opacity: 1;
  }
  56%,
  100% {
    opacity: 0;
  }
}

.qo-glow {
  position: absolute;
  inset: -10%;
  z-index: 1;
  pointer-events: none;
  border-radius: 18px;
  opacity: 0;
  background: radial-gradient(56% 56% at 50% 50%, var(--qo-charge-glow), transparent 72%);
}

.qo-spark {
  position: absolute;
  inset: 0;
  z-index: 4;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  opacity: 0;
}

.qo-arc {
  fill: none;
  stroke: var(--qo-charge);
  stroke-width: 2;
  stroke-dasharray: 0.32 0.68;
  stroke-dashoffset: 1;
  filter: drop-shadow(0 0 5px var(--qo-charge-glow));
}

.qo-wire {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}

.qo-bar {
  position: absolute;
  border-radius: 2px;
  opacity: 0;
  transform: scale(0);
  background: var(--qo-charge-lift);
  box-shadow:
    0 0 6px var(--qo-charge-glow),
    0 0 14px var(--qo-charge-haze);
  transition:
    background-color 0.3s var(--qo-ease),
    box-shadow 0.3s var(--qo-ease);
}

.qo[data-state="checking"] .qo-slot {
  background: var(--qo-check-bg);
  box-shadow: inset 0 0 0 1.6px var(--qo-charge);
}

.qo[data-wired] .qo-slot {
  background: var(--qo-ok-slot);
  box-shadow: inset 0 0 0 1.8px var(--qo-ok);
}

.qo[data-wired] .qo-digit {
  color: var(--qo-ok-lift);
}

.qo[data-wired] .qo-bar {
  background: var(--qo-ok-lift);
  box-shadow:
    0 0 8px var(--qo-ok-glow),
    0 0 20px var(--qo-ok-haze);
}

.qo[data-wired] .qo-glow {
  background: radial-gradient(56% 56% at 50% 50%, var(--qo-ok-glow), transparent 72%);
}

.qo[data-state="error"] .qo-slot,
.qo[data-state="error"] .qo-slot:focus-within {
  background: var(--qo-bad-bg);
  box-shadow: inset 0 0 0 1.6px var(--qo-bad-edge);
}

.qo[data-state="error"] .qo-digit {
  color: var(--qo-bad);
}

.qo-seal {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.qo-tile,
.qo-ring {
  grid-area: 1 / 1;
  border-radius: 14px;
}

.qo-tile {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--qo-slot-w);
  height: var(--qo-slot-w);
  overflow: hidden;
  background: var(--qo-ok-slot);
  box-shadow:
    inset 0 0 0 2px var(--qo-ok),
    0 12px 34px -8px var(--qo-ok-glow);
  opacity: 0;
  transform: scale(0.32);
  transition:
    opacity 0.18s linear,
    transform 0.66s var(--qo-ease);
}

.qo[data-state="ok"] .qo-tile {
  opacity: 1;
  transform: scale(1);
  transition-delay: 0.04s;
}

.qo-sheen {
  position: absolute;
  inset: -40%;
  pointer-events: none;
  opacity: 0;
  transform: translateX(-120%);
  background: linear-gradient(74deg, transparent 38%, rgba(255, 255, 255, 0.42) 50%, transparent 62%);
}

.qo[data-state="ok"] .qo-sheen {
  animation: qo-sheen 0.75s var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)) 0.46s both;
}

@keyframes qo-sheen {
  from {
    opacity: 0.9;
    transform: translateX(-120%);
  }
  to {
    opacity: 0;
    transform: translateX(120%);
  }
}

.qo-tile svg {
  position: relative;
  width: 26px;
  height: 26px;
}

.qo-check {
  stroke: var(--qo-ok-lift);
  stroke-width: 3.6;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition: stroke-dashoffset 0.4s var(--qo-ease);
}

.qo[data-state="ok"] .qo-check {
  stroke-dashoffset: 0;
  transition-delay: 0.3s;
}

.qo-ring {
  width: var(--qo-slot-w);
  height: var(--qo-slot-w);
  box-shadow: 0 0 0 2px var(--qo-ok);
  opacity: 0;
  transform: scale(0.8);
}

.qo-ring--wide {
  box-shadow: 0 0 0 1px var(--qo-ok);
}

.qo[data-state="ok"] .qo-ring {
  animation: qo-shock 0.85s var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)) 0.08s both;
}

.qo[data-state="ok"] .qo-ring--wide {
  animation: qo-shock-wide 1.15s var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)) 0.2s both;
}

@keyframes qo-shock {
  from {
    opacity: 0.85;
    transform: scale(0.8);
  }
  to {
    opacity: 0;
    transform: scale(2.2);
  }
}

@keyframes qo-shock-wide {
  from {
    opacity: 0.45;
    transform: scale(0.9);
  }
  to {
    opacity: 0;
    transform: scale(3.6);
  }
}

.qo[data-state="ok"][data-reduced] .qo-code {
  opacity: 0;
  transition: opacity 0.2s linear;
}

.qo-burst {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.qo-mote {
  grid-area: 1 / 1;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  opacity: 0;
  background: var(--qo-ok);
  box-shadow:
    0 0 7px var(--qo-ok-glow),
    0 0 16px var(--qo-ok-haze);
}

.qo-mote--sm {
  width: 3.5px;
  height: 3.5px;
}

.qo-mote--lg {
  width: 8px;
  height: 8px;
}

.qo-mote--pale {
  background: var(--qo-ok-lift);
}

@media (prefers-reduced-motion: reduce) {
  .qo *,
  .qo *::before,
  .qo *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }

  .qo .qo-slot,
  .qo .qo-tile,
  .qo .qo-code {
    transition-duration: 0.2s !important;
  }

  .qo .qo-tile {
    transform: none;
  }

  .qo .qo-ring,
  .qo .qo-sheen {
    display: none;
  }

  .qo .qo-slot:focus-within:not([data-filled]) .qo-win::after {
    animation: none;
  }
}
</style>
