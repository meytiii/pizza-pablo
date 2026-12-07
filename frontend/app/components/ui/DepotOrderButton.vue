<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'

type DepotPhase = 'idle' | 'running' | 'done'
type Ease = (t: number) => number

interface Props {
  label?: string
  doneLabel?: string
  doneMessage?: string
  runningMessage?: string
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  label: 'ثبت سفارش',
  doneLabel: 'سفارش ثبت شد',
  doneMessage: 'سفارش شما ثبت شد و برای آشپزخانه ارسال شد.',
  runningMessage: 'در حال ثبت سفارش…',
  disabled: false,
  size: 'lg',
  class: '',
})

const emit = defineEmits<{
  (e: 'press'): void
}>()

const OFF_LEFT = -130
const PARKED = 50
const OFF_RIGHT = 350
const BAY_X = PARKED + 46
const ROAD_X = 89
const ROAD_Y = 36.5
const FLOOR_Y = 24.5
const PARCEL_START_Y = -12
const WHEEL_DEG = 7.639
const PITCH_OX = 77.5
const PITCH_OY = 34.5
const SHUTTER_TOP = 8
const BAY_H = 24
const TICK_XS = [6, 46, 86, 126, 166, 206, 246, 286]

const BODY =
  'M4 34 L4 9 Q4 4 9 4 L80 4 L80 12 L97 12 L107 22 L112 22 Q117 22 117 28 L117 34 Z'

function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t
  const sy = (t: number) => ((ay * t + by) * t + cy) * t
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 6; i++) {
      const err = sx(t) - x
      if (Math.abs(err) < 1e-5) return sy(t)
      const d = dx(t)
      if (Math.abs(d) < 1e-6) break
      t -= err / d
    }
    let lo = 0
    let hi = 1
    t = x
    for (let i = 0; i < 24; i++) {
      const v = sx(t)
      if (Math.abs(v - x) < 1e-5) break
      if (v < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return sy(t)
  }
}

const LINEAR: Ease = (t) => t
const EASE_OUT = bezier(0, 0, 0.58, 1)
const BRAKE = bezier(0.24, 0.62, 0.3, 1)
const LAUNCH = bezier(0.5, 0, 0.74, 0.52)
const SETTLE = bezier(0.22, 1, 0.36, 1)
const DROP = bezier(0.42, 0, 0.72, 1)
const SHUTTER_UP = bezier(0.3, 0.85, 0.35, 1)
const SHUTTER_DOWN = bezier(0.45, 0, 0.4, 1)
const HOP_RISE = bezier(0.2, 0.72, 0.4, 1)
const HOP_FALL = bezier(0.5, 0, 0.85, 0.6)

class Channel {
  v: number
  private a: number
  private b: number
  private t = 1
  private d = 0
  private e: Ease = LINEAR

  constructor(v: number) {
    this.v = v
    this.a = v
    this.b = v
  }

  to(b: number, d: number, e: Ease) {
    this.a = this.v
    this.b = b
    this.d = d
    this.e = e
    this.t = d > 0 ? 0 : 1
    if (this.t === 1) this.v = b
  }

  set(v: number) {
    this.v = v
    this.a = v
    this.b = v
    this.t = 1
  }

  tick(dt: number): boolean {
    if (this.t >= 1) return false
    this.t = Math.min(1, this.t + dt / this.d)
    this.v = this.a + (this.b - this.a) * this.e(this.t)
    return true
  }
}

function reducedQuery() {
  return typeof window !== 'undefined'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null
}

const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
const clipId = (name: string) => `dp${uid}-${name}`

const phase = ref<DepotPhase>('idle')
const said = ref('')
const driving = ref(false)
const braking = ref(false)
const launching = ref(false)

const vanEl = ref<SVGGElement | null>(null)
const liftEl = ref<SVGGElement | null>(null)
const pitchEl = ref<SVGGElement | null>(null)
const curtainEl = ref<SVGRectElement | null>(null)
const railEl = ref<SVGRectElement | null>(null)
const wheelAEl = ref<SVGGElement | null>(null)
const wheelBEl = ref<SVGGElement | null>(null)
const parcelEl = ref<SVGGElement | null>(null)
const cutEl = ref<SVGRectElement | null>(null)

const vx = new Channel(OFF_LEFT)
const shutter = new Channel(1)
const pitch = new Channel(0)
const bob = new Channel(0)
const px = new Channel(ROAD_X)
const py = new Channel(PARCEL_START_Y)
const all = [vx, shutter, pitch, bob, px, py]

let aboard = false
let raf = 0
let last = 0
let alive = false
let timers: number[] = []
let settleWaiters: Array<() => void> = []

const running = computed(() => phase.value === 'running')

const accessibleName = computed(() => {
  if (phase.value === 'running') return props.runningMessage
  if (phase.value === 'done') return `${props.doneLabel}؛ بازنشانی`
  return undefined
})

function draw() {
  const x = vx.v
  vanEl.value?.setAttribute('transform', `translate(${x.toFixed(2)} 3.5)`)
  const spin = `rotate(${(x * WHEEL_DEG).toFixed(2)})`
  wheelAEl.value?.setAttribute('transform', spin)
  wheelBEl.value?.setAttribute('transform', spin)
  liftEl.value?.setAttribute('transform', `translate(0 ${bob.v.toFixed(3)})`)
  pitchEl.value?.setAttribute(
    'transform',
    `rotate(${pitch.v.toFixed(3)} ${PITCH_OX} ${PITCH_OY})`,
  )
  const s = shutter.v
  curtainEl.value?.setAttribute(
    'transform',
    `translate(0 ${SHUTTER_TOP}) scale(1 ${s.toFixed(4)}) translate(0 ${-SHUTTER_TOP})`,
  )
  railEl.value?.setAttribute('transform', `translate(0 ${((s - 1) * BAY_H).toFixed(3)})`)
  parcelEl.value?.setAttribute(
    'transform',
    `translate(${(px.v - x).toFixed(2)} ${py.v.toFixed(2)})`,
  )
  const hidden = aboard ? Math.max(0, s * BAY_H - 9) : -40
  cutEl.value?.setAttribute('y', (-7.5 + hidden).toFixed(3))
}

function flushSettle() {
  const waiters = settleWaiters
  settleWaiters = []
  waiters.forEach((resolve) => resolve())
}

function loop(t: number) {
  const dt = last ? Math.min(64, t - last) : 16.7
  last = t
  let moving = false
  for (const channel of all) moving = channel.tick(dt) || moving
  draw()
  if (moving) raf = requestAnimationFrame(loop)
  else {
    raf = 0
    last = 0
  }
}

function kick() {
  if (!raf && alive) {
    last = 0
    raf = requestAnimationFrame(loop)
  }
}

function stopVan() {
  driving.value = false
  braking.value = false
  launching.value = false
}

function clearTimers() {
  timers.forEach((id) => window.clearTimeout(id))
  timers = []
}

function rewind() {
  stopVan()
  aboard = false
  vx.set(OFF_LEFT)
  shutter.set(1)
  pitch.set(0)
  bob.set(0)
  px.set(ROAD_X)
  py.set(PARCEL_START_Y)
  draw()
}

function reset() {
  clearTimers()
  rewind()
  phase.value = 'idle'
  said.value = ''
  flushSettle()
}

const SCORE: Array<[number, () => void]> = [
  [80, () => py.to(ROAD_Y, 300, DROP)],

  [
    260,
    () => {
      driving.value = true
      vx.to(PARKED, 880, BRAKE)
    },
  ],
  [940, () => (braking.value = true)],
  [1140, () => pitch.to(1.8, 150, EASE_OUT)],
  [
    1300,
    () => {
      driving.value = false
      braking.value = false
      pitch.to(0, 360, SETTLE)
    },
  ],

  [1380, () => shutter.to(0, 300, SHUTTER_UP)],

  [
    1810,
    () => {
      px.to(93, 210, LINEAR)
      py.to(17.5, 210, HOP_RISE)
    },
  ],
  [
    2020,
    () => {
      px.to(BAY_X, 160, LINEAR)
      py.to(FLOOR_Y, 160, HOP_FALL)
    },
  ],
  [
    2180,
    () => {
      aboard = true
      bob.to(1.5, 90, EASE_OUT)
    },
  ],
  [2270, () => bob.to(0, 320, SETTLE)],

  [2420, () => shutter.to(1, 280, SHUTTER_DOWN)],

  [2760, () => pitch.to(-2, 160, EASE_OUT)],
  [
    2920,
    () => {
      driving.value = true
      launching.value = true
      vx.to(OFF_RIGHT, 760, LAUNCH)
      pitch.to(0.5, 340, SETTLE)
    },
  ],
  [3260, () => pitch.to(0, 300, EASE_OUT)],

  [
    3700,
    () => {
      driving.value = false
      launching.value = false
      phase.value = 'done'
      said.value = props.doneMessage
      flushSettle()
    },
  ],
]

function runStill() {
  clearTimers()
  rewind()
  phase.value = 'done'
  said.value = props.doneMessage
  flushSettle()
}

function run() {
  rewind()
  phase.value = 'running'
  said.value = props.runningMessage
  timers = SCORE.map(([at, beat]) =>
    window.setTimeout(() => {
      if (!alive) return
      beat()
      kick()
    }, at),
  )
}

function press() {
  if (props.disabled || phase.value === 'running') return
  if (phase.value === 'done') {
    reset()
    return
  }
  emit('press')
  if (reducedQuery()?.matches) runStill()
  else run()
}

function replay() {
  if (reducedQuery()?.matches) runStill()
  else run()
}

function settle(): Promise<void> {
  if (phase.value !== 'running') return Promise.resolve()
  return new Promise<void>((resolve) => settleWaiters.push(resolve))
}

let motion: MediaQueryList | null = null
const onMotionChange = (e: MediaQueryListEvent) => {
  if (e.matches && phase.value === 'running') runStill()
}

onMounted(() => {
  alive = true
  rewind()
  motion = reducedQuery()
  motion?.addEventListener('change', onMotionChange)
})

onBeforeUnmount(() => {
  alive = false
  clearTimers()
  cancelAnimationFrame(raf)
  raf = 0
  flushSettle()
  motion?.removeEventListener('change', onMotionChange)
  motion = null
})

defineExpose({ press, reset, replay, settle })
</script>

<template>
  <div
    class="dp-root"
    :class="props.class"
    :data-phase="phase"
    :data-size="props.size"
    :data-disabled="props.disabled || undefined"
  >
    <button
      type="button"
      class="dp-cta"
      :aria-label="accessibleName"
      :aria-disabled="running || undefined"
      :aria-busy="running || undefined"
      :disabled="props.disabled"
      @click="press"
    >
      <span class="dp-scene" aria-hidden="true">
        <svg viewBox="0 0 332 62" preserveAspectRatio="xMidYMid slice" focusable="false">
          <defs>
            <clipPath :id="clipId('body')" clipPathUnits="userSpaceOnUse">
              <path :d="BODY" />
            </clipPath>
            <pattern
              :id="clipId('slats')"
              width="4"
              height="3.4"
              patternUnits="userSpaceOnUse"
            >
              <rect class="dp-slat" width="4" height="3.4" />
              <rect class="dp-slat-line" width="4" height="1.1" y="2.3" />
            </pattern>
            <linearGradient :id="clipId('beam')" x1="0" y1="0" x2="1" y2="0">
              <stop class="dp-beam-near" offset="0" />
              <stop class="dp-beam-far" offset="1" />
            </linearGradient>
            <radialGradient :id="clipId('pool')" cx=".5" cy="1" r=".72">
              <stop class="dp-pool-near" offset="0" />
              <stop class="dp-pool-far" offset="1" />
            </radialGradient>
            <clipPath :id="clipId('cut')" clipPathUnits="userSpaceOnUse">
              <rect ref="cutEl" x="-20" y="-47.5" width="40" height="60" />
            </clipPath>
          </defs>

          <g>
            <ellipse cx="128" cy="47.5" rx="86" ry="15" :fill="`url(#${clipId('pool')})`" />
            <line class="dp-road-edge" x1="-20" y1="47.5" x2="352" y2="47.5" />
            <g class="dp-road-ticks">
              <line v-for="x in TICK_XS" :key="x" :x1="x" y1="53" :x2="x + 18" y2="53" />
            </g>
          </g>

          <g
            ref="vanEl"
            class="dp-van"
            :class="{ 'is-driving': driving, 'is-braking': braking, 'is-launching': launching }"
            transform="translate(-130 3.5)"
          >
            <g class="dp-speed">
              <line x1="-24" y1="12" x2="-6" y2="12" />
              <line x1="-30" y1="21" x2="-8" y2="21" />
              <line x1="-22" y1="30" x2="-5" y2="30" />
            </g>
            <g class="dp-dust">
              <circle cx="10" cy="41" r="3.4" />
              <circle cx="1" cy="38" r="2.6" />
              <circle cx="-6" cy="42" r="2" />
            </g>

            <g ref="liftEl">
              <g ref="pitchEl">
                <path class="dp-shell" :d="BODY" />
                <g :clip-path="`url(#${clipId('body')})`">
                  <rect class="dp-stripe" x="0" y="26.5" width="122" height="4" />
                  <rect class="dp-shade" x="0" y="30.5" width="122" height="4" />
                  <rect class="dp-roof" x="0" y="4" width="82" height="2.6" />
                </g>

                <rect class="dp-bay" x="30" y="8" width="32" height="24" rx="1.2" />
                <rect class="dp-bay-floor" x="30" y="30.6" width="32" height="1.4" />
                <rect
                  ref="curtainEl"
                  x="30"
                  y="8"
                  width="32"
                  height="24"
                  :fill="`url(#${clipId('slats')})`"
                />
                <rect
                  ref="railEl"
                  class="dp-rail"
                  x="29.4"
                  y="30"
                  width="33.2"
                  height="2.2"
                  rx="1.1"
                />
                <rect
                  class="dp-bay-frame"
                  x="29.4"
                  y="7.4"
                  width="33.2"
                  height="25.2"
                  rx="1.6"
                />

                <path class="dp-glass" d="M82.5 14 L89.4 14 L89.4 21 L82.5 21 Z" />
                <path class="dp-glass" d="M91 14 L96 14 L103.6 21 L91 21 Z" />
                <line class="dp-seam" x1="80.8" y1="12.4" x2="80.8" y2="33" />
                <line class="dp-handle" x1="83.6" y1="24.4" x2="87.4" y2="24.4" />
                <path class="dp-mirror" d="M96.6 12.6 L100.4 10.4" />

                <text class="dp-mark" x="17" y="19.6">پابلو</text>

                <rect
                  class="dp-lamp dp-lamp--tail"
                  x="4.4"
                  y="24"
                  width="2.6"
                  height="4.4"
                  rx="1.2"
                />
                <rect
                  class="dp-lamp dp-lamp--head"
                  x="113.6"
                  y="23.8"
                  width="3.4"
                  height="3.6"
                  rx="1.4"
                />
                <path
                  class="dp-beam"
                  d="M116 24 L155 16 L155 34 L116 29 Z"
                  :fill="`url(#${clipId('beam')})`"
                />
              </g>
            </g>

            <g transform="translate(22 36.5)">
              <g ref="wheelAEl">
                <circle class="dp-tyre" r="7.5" />
                <circle class="dp-rim" r="4.2" />
                <path
                  class="dp-spokes"
                  d="M0 -4.2 L0 4.2 M-3.64 -2.1 L3.64 2.1 M-3.64 2.1 L3.64 -2.1"
                />
                <circle class="dp-tyre" r="1.5" />
              </g>
            </g>
            <g transform="translate(99 36.5)">
              <g ref="wheelBEl">
                <circle class="dp-tyre" r="7.5" />
                <circle class="dp-rim" r="4.2" />
                <path
                  class="dp-spokes"
                  d="M0 -4.2 L0 4.2 M-3.64 -2.1 L3.64 2.1 M-3.64 2.1 L3.64 -2.1"
                />
                <circle class="dp-tyre" r="1.5" />
              </g>
            </g>

            <g ref="parcelEl" :transform="`translate(${ROAD_X - OFF_LEFT} ${PARCEL_START_Y})`">
              <g :clip-path="`url(#${clipId('cut')})`">
                <rect
                  class="dp-parcel-box"
                  x="-7.5"
                  y="-7.5"
                  width="15"
                  height="15"
                  rx="1.4"
                />
                <path class="dp-parcel-tape" d="M-7.5 -1.4 L7.5 -1.4 M1.2 -7.5 L1.2 7.5" />
                <rect class="dp-parcel-label" x="-5.4" y="-6" width="5.2" height="3.6" rx=".8" />
              </g>
            </g>
          </g>
        </svg>
      </span>

      <span class="dp-labels">
        <span class="dp-label dp-label--go">{{ props.label }}</span>
        <span class="dp-label dp-label--done">
          <svg class="dp-tick" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4.6 12.7 L9.6 17.6 L19.4 7.2" pathLength="1" />
          </svg>
          {{ props.doneLabel }}
        </span>
      </span>
    </button>
    <p class="dp-sr" role="status" aria-live="polite">{{ said }}</p>
  </div>
</template>

<style scoped>
.dp-root {
  --dp-brand: #f59e0b;
  --dp-cream: #faf8f5;
  --dp-lamp: #ffd08a;
  --dp-asphalt-1: #262626;
  --dp-asphalt-2: #0b0b0b;
  --dp-shell: #faf8f5;
  --dp-shell-lit: #ffffff;
  --dp-glass: #141414;
  --dp-tyre: #141414;
  --dp-slat-a: #d8d4c8;
  --dp-slat-b: #b0aca0;
  --dp-kraft: #c98a4b;
  --dp-mint: #a8f0c0;
  --dp-forest-1: #1e5e22;
  --dp-forest-2: #0f3a12;
  --dp-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --dp-font: 'IRANYekan', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
  position: relative;
  width: 100%;
  max-width: 356px;
  margin-inline: auto;
  font-family: var(--dp-font);
}

.dp-cta {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 62px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  overflow: hidden;
  isolation: isolate;
  font: inherit;
  color: var(--dp-cream);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: transform 220ms var(--dp-ease-out);
}

.dp-root[data-size='md'] .dp-cta {
  height: 54px;
}

.dp-root[data-size='sm'] .dp-cta {
  height: 44px;
}

.dp-cta::before,
.dp-cta::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
}

.dp-cta::before {
  background: linear-gradient(180deg, rgb(255 255 255 / 0.09), rgb(255 255 255 / 0) 42%),
    linear-gradient(180deg, var(--dp-asphalt-1), var(--dp-asphalt-2));
}

.dp-cta::after {
  background: linear-gradient(180deg, rgb(255 255 255 / 0.1), rgb(255 255 255 / 0) 44%),
    linear-gradient(180deg, var(--dp-forest-1), var(--dp-forest-2));
  opacity: 0;
  transition: opacity 320ms var(--dp-ease-out);
}

@media (hover: hover) and (pointer: fine) {
  .dp-cta:hover {
    transform: translateY(-1px);
  }
}

.dp-cta:active {
  transform: translateY(0) scale(0.988);
}

.dp-cta:focus-visible {
  outline: 2px solid #c81e1e;
  outline-offset: 3px;
}

.dp-cta[aria-disabled='true'] {
  cursor: default;
}

.dp-cta[aria-disabled='true']:hover,
.dp-cta[aria-disabled='true']:active {
  transform: none;
}

.dp-root[data-disabled='true'] .dp-cta {
  cursor: not-allowed;
  opacity: 0.5;
}

.dp-root[data-disabled='true'] .dp-cta:hover {
  transform: none;
}

.dp-labels {
  position: relative;
  z-index: 3;
  display: grid;
  grid-template-areas: 'l';
  place-items: center;
  max-width: calc(100% - 32px);
}

.dp-label {
  grid-area: l;
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
  transition: opacity 180ms linear, transform 320ms var(--dp-ease-out),
    visibility 180ms linear;
}

.dp-root[data-size='md'] .dp-label {
  font-size: 14px;
}

.dp-root[data-size='sm'] .dp-label {
  font-size: 12px;
  gap: 7px;
}

.dp-label--go {
  opacity: 1;
  visibility: visible;
  transform: none;
}

.dp-label--done {
  opacity: 0;
  visibility: hidden;
  transform: translateY(9px);
}

.dp-tick {
  width: 19px;
  height: 19px;
  flex: none;
  fill: none;
  stroke: var(--dp-mint);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition: stroke-dashoffset 420ms var(--dp-ease-out);
}

.dp-root[data-size='sm'] .dp-tick {
  width: 15px;
  height: 15px;
}

.dp-scene {
  position: absolute;
  inset: 0;
  z-index: 1;
  opacity: 0;
  transition: opacity 240ms linear;
}

.dp-scene svg {
  display: block;
  width: 100%;
  height: 100%;
}

.dp-road-edge {
  stroke: rgb(255 255 255 / 0.17);
  stroke-width: 1;
}

.dp-road-ticks {
  stroke: rgb(255 255 255 / 0.1);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.dp-pool-near {
  stop-color: var(--dp-lamp);
  stop-opacity: 0.17;
}

.dp-pool-far {
  stop-color: var(--dp-lamp);
  stop-opacity: 0;
}

.dp-tyre {
  fill: var(--dp-tyre);
}

.dp-rim {
  fill: var(--dp-shell);
}

.dp-spokes {
  stroke: var(--dp-tyre);
  stroke-width: 1.1;
  stroke-linecap: round;
  fill: none;
}

.dp-shell {
  fill: var(--dp-shell);
}

.dp-roof {
  fill: var(--dp-shell-lit);
}

.dp-stripe {
  fill: var(--dp-brand);
}

.dp-shade {
  fill: rgb(23 20 15 / 0.12);
}

.dp-glass {
  fill: var(--dp-glass);
}

.dp-seam {
  stroke: rgb(23 20 15 / 0.22);
  stroke-width: 0.8;
}

.dp-handle {
  stroke: rgb(23 20 15 / 0.35);
  stroke-width: 1.1;
  stroke-linecap: round;
}

.dp-mirror {
  stroke: var(--dp-glass);
  stroke-width: 1.4;
  stroke-linecap: round;
}

.dp-mark {
  fill: #3a332c;
  font-family: var(--dp-font);
  font-size: 5.4px;
  font-weight: 800;
  text-anchor: middle;
}

.dp-bay {
  fill: #100d0b;
}

.dp-bay-floor {
  fill: #4a4038;
}

.dp-bay-frame {
  fill: none;
  stroke: rgb(23 20 15 / 0.3);
  stroke-width: 1;
}

.dp-slat {
  fill: var(--dp-slat-a);
}

.dp-slat-line,
.dp-rail {
  fill: var(--dp-slat-b);
}

.dp-lamp {
  fill: var(--dp-lamp);
  opacity: 0.34;
  transition: opacity 160ms linear;
}

.dp-lamp--head {
  opacity: 0.5;
}

.dp-beam {
  opacity: 0;
  transition: opacity 260ms linear;
}

.dp-beam-near {
  stop-color: var(--dp-lamp);
  stop-opacity: 0.5;
}

.dp-beam-far {
  stop-color: var(--dp-lamp);
  stop-opacity: 0;
}

.dp-van.is-driving .dp-beam,
.dp-van.is-driving .dp-lamp--head {
  opacity: 1;
}

.dp-van.is-braking .dp-lamp--tail {
  opacity: 1;
}

.dp-speed {
  stroke: var(--dp-cream);
  stroke-width: 1.4;
  stroke-linecap: round;
  opacity: 0;
  transition: opacity 140ms linear;
}

.dp-van.is-launching .dp-speed {
  opacity: 0.5;
  transition-delay: 90ms;
}

.dp-dust {
  fill: var(--dp-cream);
  opacity: 0;
}

.dp-van.is-launching .dp-dust {
  animation: dp-dust 620ms var(--dp-ease-out) 40ms 1;
}

@keyframes dp-dust {
  0% {
    opacity: 0;
    transform: translate(0, 0) scale(0.4);
  }
  22% {
    opacity: 0.2;
    transform: translate(-3px, -1px) scale(0.85);
  }
  100% {
    opacity: 0;
    transform: translate(-18px, -5px) scale(1.6);
  }
}

.dp-parcel-box {
  fill: var(--dp-kraft);
}

.dp-parcel-tape {
  stroke: var(--dp-brand);
  stroke-width: 1.5;
}

.dp-parcel-label {
  fill: var(--dp-shell);
}

.dp-root[data-phase='running'] .dp-scene {
  opacity: 1;
}

.dp-root[data-phase='running'] .dp-label--go,
.dp-root[data-phase='done'] .dp-label--go {
  opacity: 0;
  visibility: hidden;
  transform: translateY(-9px);
}

.dp-root[data-phase='done'] .dp-cta::after {
  opacity: 1;
}

.dp-root[data-phase='done'] .dp-label--done {
  opacity: 1;
  visibility: visible;
  transform: none;
}

.dp-root[data-phase='done'] .dp-tick {
  stroke-dashoffset: 0;
  transition-delay: 120ms;
}

.dp-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

@media (forced-colors: active) {
  .dp-cta {
    border: 1px solid ButtonText;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dp-scene {
    display: none;
  }
  .dp-cta,
  .dp-cta:hover,
  .dp-cta:active {
    transform: none;
    transition: none;
  }
  .dp-label,
  .dp-root[data-phase] .dp-label--go,
  .dp-root[data-phase] .dp-label--done {
    transform: none;
    transition: opacity 300ms linear, visibility 300ms linear;
  }
  .dp-tick {
    stroke-dashoffset: 0;
    transition: none;
  }
}
</style>
