<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { Check, ChevronLeft, ChevronRight, Clock, Pause, Play, Plus, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import type { ProductSummaryPublic } from '~/types'
import { useMenuStore } from '~/stores/menu'
import { useCartStore } from '~/stores/cart'
import { useReceiptStore } from '~/stores/receipt'
import { usePersian } from '~/composables/usePersian'
import { storefrontApi } from '~/api'
import GooeyButton from '~/components/ui/GooeyButton.vue'
import LazyImage from '~/components/ui/LazyImage.vue'

const props = withDefaults(
  defineProps<{
    items: ProductSummaryPublic[]
    speed?: number
    autoplay?: boolean
    interval?: number
    caption?: string
  }>(),
  {
    speed: 24,
    autoplay: true,
    interval: 3200,
    caption: 'روی هر ظرف نگه دارید تا میز بایستد، بکشید تا بچرخد و روی آن بزنید تا سفارش دهید.',
  }
)

const menuStore = useMenuStore()
const cartStore = useCartStore()
const receiptStore = useReceiptStore()
const { toPersianDigits, formatToman } = usePersian()

const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')

const SPACING = 1.35
const CURVE = 0.95
const BAND = 1.22
const TILT = 0.8
const SLAT = 0.34
const LIFT_Y = -6
const LIFT_SCALE = 0.08
const BACK_SHADE = 0.15
const CHIP_ROOM = 34
const HOLD = 1400
const RUN = 0
const SEEK = 1
const DRAG = 2

const TIER_COLORS = ['#F59E0B', '#EA580C', '#DC2626', '#C81E1E', '#991B1B']

type Geo = {
  width: number
  height: number
  d: number
  r: number
  s: number
  l: number
  pitch: number
  n: number
  kb: number
  cx: number
  ym: number
  a: number
  b: number
  band: number
  slats: number
  side: number
  edgeTop: number
}

type Point = { x: number; z: number; nx: number; nz: number; tx: number; tz: number }

type Sim = {
  offset: number
  v: number
  mode: number
  target: number
  lift: number[]
  vlift: number[]
  z: number[]
  lane: string[]
  raf: number
  last: number
  visible: boolean
  init: boolean
  touched: boolean
  l: number
  center: number
  px: number
  py: number
  inside: boolean
  lock: boolean
  lockX: number
  lockY: number
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function along(g: Geo, u: number): Point {
  const { s, r } = g
  let t = ((u % g.l) + g.l) % g.l
  if (t < s) return { x: s / 2 - t, z: r, nx: 0, nz: 1, tx: -1, tz: 0 }
  t -= s
  const arc = Math.PI * r
  if (t < arc) {
    const f = t / r
    const sin = Math.sin(f)
    const cos = Math.cos(f)
    return { x: -s / 2 - r * sin, z: r * cos, nx: -sin, nz: cos, tx: -cos, tz: -sin }
  }
  t -= arc
  if (t < s) return { x: -s / 2 + t, z: -r, nx: 0, nz: -1, tx: 1, tz: 0 }
  t -= s
  const f = Math.min(Math.PI, t / r)
  const sin = Math.sin(f)
  const cos = Math.cos(f)
  return { x: s / 2 + r * sin, z: -r * cos, nx: sin, nz: -cos, tx: cos, tz: sin }
}

function project(g: Geo, x: number, z: number) {
  const k = g.a + g.b * z
  return { x: g.cx + x * k, y: g.ym + TILT * (g.a * z + (g.b * z * z) / 2), k }
}

function makeGeo(width: number, n: number, d: number, kb: number): Geo {
  const l = Math.max(1, n) * SPACING * d
  const r = Math.min(CURVE * d, l / (2 * Math.PI))
  const s = Math.max(0, (l - 2 * Math.PI * r) / 2)
  const g: Geo = {
    width,
    height: 0,
    d,
    r,
    s,
    l,
    pitch: l / Math.max(1, n),
    n: Math.max(1, n),
    kb,
    cx: width / 2,
    ym: 0,
    a: (1 + kb) / 2,
    b: (1 - kb) / (2 * r),
    band: BAND * d,
    slats: Math.max(10, Math.round(l / (SLAT * d))),
    side: Math.max(3, d * 0.07),
    edgeTop: 0,
  }
  let top = Infinity
  let bottom = -Infinity
  let edge = Infinity
  for (let j = 0; j < 120; j++) {
    const p = along(g, (j / 120) * l)
    const rim = project(g, p.x + (p.nx * g.band) / 2, p.z + (p.nz * g.band) / 2)
    const plate = project(g, p.x, p.z)
    const half = (plate.k * d * TILT) / 2
    edge = Math.min(edge, rim.y)
    top = Math.min(top, rim.y, plate.y + (LIFT_Y / 100) * half * 2 - half * (1 + LIFT_SCALE) - CHIP_ROOM)
    bottom = Math.max(bottom, rim.y + g.side + d * 0.06, plate.y + half + d * 0.08)
  }
  g.ym = Math.ceil(-top) + 2
  g.height = Math.ceil(bottom - top) + 4
  g.edgeTop = edge + g.ym
  return g
}

function halfSpan(g: Geo) {
  let span = 0
  for (let j = 0; j < 120; j++) {
    const p = along(g, (j / 120) * g.l)
    const rim = project(g, p.x + (p.nx * g.band) / 2, p.z + (p.nz * g.band) / 2)
    const plate = project(g, p.x, p.z)
    span = Math.max(
      span,
      Math.abs(rim.x - g.cx) + 3,
      Math.abs(plate.x - g.cx) + (plate.k * g.d * (1 + LIFT_SCALE)) / 2
    )
  }
  return span
}

function edgePath(g: Geo, offset: number) {
  let d = ''
  const steps = 168
  for (let j = 0; j < steps; j++) {
    const p = along(g, (j / steps) * g.l)
    const q = project(g, p.x + p.nx * offset, p.z + p.nz * offset)
    d += `${j ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`
  }
  return `${d}Z`
}

function slatPath(g: Geo, offset: number, shift: number) {
  const half = g.band * 0.46
  const pitch = g.l / g.slats
  const bulge = pitch * 0.2
  let d = ''
  for (let j = 0; j < g.slats; j++) {
    const p = along(g, offset + shift + j * pitch)
    const inner = project(g, p.x - p.nx * half, p.z - p.nz * half)
    const outer = project(g, p.x + p.nx * half, p.z + p.nz * half)
    const mid = project(g, p.x + p.tx * bulge, p.z + p.tz * bulge)
    d += `M${inner.x.toFixed(1)} ${inner.y.toFixed(1)}Q${(2 * mid.x - (inner.x + outer.x) / 2).toFixed(1)} ${(2 * mid.y - (inner.y + outer.y) / 2).toFixed(1)} ${outer.x.toFixed(1)} ${outer.y.toFixed(1)}`
  }
  return d
}

function pose(g: Geo, offset: number, i: number) {
  const p = along(g, offset - i * g.pitch)
  const q = project(g, p.x, p.z)
  return { x: q.x, y: q.y, k: q.k, depth: (p.z + g.r) / (2 * g.r) }
}

function centerOf(g: Geo, offset: number) {
  return ((Math.round((offset - g.s / 2) / g.pitch) % g.n) + g.n) % g.n
}

const sim: Sim = {
  offset: 0,
  v: 0,
  mode: RUN,
  target: 0,
  lift: [],
  vlift: [],
  z: [],
  lane: [],
  raf: 0,
  last: 0,
  visible: true,
  init: false,
  touched: false,
  l: 0,
  center: -1,
  px: 0,
  py: 0,
  inside: false,
  lock: false,
  lockX: 0,
  lockY: 0,
}

const sectionEl = ref<HTMLElement | null>(null)
const stageEl = ref<HTMLElement | null>(null)
const seamEl = ref<SVGPathElement | null>(null)
const glintEl = ref<SVGPathElement | null>(null)
const dialogEl = ref<HTMLElement | null>(null)
const figureEl = ref<HTMLElement | null>(null)
const closeBtnEl = ref<HTMLButtonElement | null>(null)

const plateEls: (HTMLButtonElement | null)[] = []
const liftEls: (HTMLElement | null)[] = []
const shadeEls: (HTMLElement | null)[] = []
const shadowEls: (HTMLElement | null)[] = []
const anchorEls: (HTMLElement | null)[] = []

function setPlateEl(i: number, el: unknown) {
  plateEls[i] = (el as HTMLButtonElement) ?? null
}

function setLiftEl(i: number, el: unknown) {
  liftEls[i] = (el as HTMLElement) ?? null
}

function setShadeEl(i: number, el: unknown) {
  shadeEls[i] = (el as HTMLElement) ?? null
}

function setShadowEl(i: number, el: unknown) {
  shadowEls[i] = (el as HTMLElement) ?? null
}

function setAnchorEl(i: number, el: unknown) {
  anchorEls[i] = (el as HTMLElement) ?? null
}

const sectionW = ref(0)
const stageW = ref(0)
const active = ref<number | null>(null)
const paused = ref(false)
const openIndex = ref<number | null>(null)
const lifted = ref<number | null>(null)
const reduced = ref(false)
const playing = ref(props.autoplay)
const center = ref(0)
const shown = ref(false)
const added = ref(false)

const wide = computed(() => sectionW.value >= 1024)
const narrow = computed(() => sectionW.value > 0 && sectionW.value < 480)
const kb = computed(() => (narrow.value ? 0.6 : 0.68))

const geo = computed<Geo | null>(() => {
  if (!stageW.value || plateCount.value === 0) return null
  const span = halfSpan(makeGeo(1000, plateCount.value, 100, kb.value)) / 100
  const cap = wide.value ? 150 : clamp(sectionW.value * 0.143, 96, 150)
  const fit = (stageW.value - 8) / (2 * span)
  return makeGeo(stageW.value, plateCount.value, Math.round(clamp(fit, Math.min(96, cap), cap)), kb.value)
})

const paths = computed(() => {
  const g = geo.value
  if (!g) return null
  return {
    outer: edgePath(g, g.band / 2),
    inner: edgePath(g, -g.band / 2),
    island: edgePath(g, -g.band / 2 - g.d * 0.035),
  }
})

const shadowBlur = computed(() => Math.max(2, (geo.value?.d ?? 100) * 0.045))
const softBlur = computed(() => ((geo.value?.d ?? 100) * 0.06).toFixed(1))
const plateSide = computed(() => (geo.value ? geo.value.side : 4))

const counterStyle = computed(() => {
  const g = geo.value
  if (!g) return {}
  const top = Math.max(0, g.edgeTop - g.d * 0.34)
  return {
    top: `${top}px`,
    height: `${Math.max(0, g.ym - top)}px`,
    background:
      'linear-gradient(to bottom, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px, rgba(255, 255, 255, 0.035) 40%, transparent)',
    WebkitMaskImage: 'linear-gradient(to right, transparent, black 18%, black 82%, transparent)',
    maskImage: 'linear-gradient(to right, transparent, black 18%, black 82%, transparent)',
  }
})

const themeStyle = {
  '--pc-belt': 'color-mix(in oklab, var(--color-brand-black) 74%, var(--color-surface-warm))',
  '--pc-belt-side': 'color-mix(in oklab, var(--color-brand-black) 90%, var(--color-surface-warm))',
  '--pc-rail': 'color-mix(in oklab, var(--color-accent-yellow) 58%, var(--color-brand-black))',
  '--pc-island': 'color-mix(in oklab, var(--color-brand-black) 80%, var(--color-surface-warm))',
  '--pc-island-low': 'color-mix(in oklab, var(--color-brand-black) 86%, var(--color-surface-warm))',
  '--pc-island-wall': 'color-mix(in oklab, var(--color-brand-black) 92%, var(--color-surface-warm))',
} as Record<string, string>

interface BeltPlate {
  key: string
  product: ProductSummaryPublic
}

const beltItems = computed<BeltPlate[]>(() => {
  const source = props.items
  if (source.length === 0) return []
  const copies = Math.max(1, Math.ceil(8 / source.length))
  const plates: BeltPlate[] = []
  for (let copy = 0; copy < copies; copy++) {
    for (const product of source) plates.push({ key: `${product.id}-${copy}`, product })
  }
  return plates
})

const plateCount = computed(() => beltItems.value.length)

const priceRange = computed(() => {
  const prices = props.items.map(item => item.price)
  if (prices.length === 0) return { min: 0, max: 0 }
  return { min: Math.min(...prices), max: Math.max(...prices) }
})

function tierOf(price: number): number {
  const { min, max } = priceRange.value
  if (max <= min) return 3
  return clamp(Math.round(1 + ((price - min) / (max - min)) * 4), 1, 5)
}

function tierColor(tier: number): string {
  return TIER_COLORS[clamp(Math.round(tier), 1, 5) - 1] ?? TIER_COLORS[0]!
}

const legend = computed(() => {
  const entries: { tier: number; label: string }[] = []
  for (let tier = 1; tier <= 5; tier++) {
    const match = props.items.filter(item => tierOf(item.price) === tier)
    if (match.length === 0) continue
    const cheapest = match.reduce((a, b) => (a.price <= b.price ? a : b))
    entries.push({ tier, label: formatToman(cheapest.price) })
  }
  return entries
})

const activeItem = computed(() =>
  active.value === null ? null : beltItems.value[active.value]?.product ?? null
)

const openItem = computed(() =>
  openIndex.value === null ? null : beltItems.value[openIndex.value]?.product ?? null
)

const openTier = computed(() => (openItem.value ? tierOf(openItem.value.price) : 1))

const openPosition = computed(() => {
  if (openIndex.value === null) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${toPersianDigits(pad(openIndex.value + 1))} / ${toPersianDigits(pad(plateCount.value))}`
})

const roving = computed(() => active.value ?? center.value)

const pointer = { id: -1, index: -1, x: 0, y: 0, moved: false, start: 0, lane: 1, lastX: 0, lastT: 0, v: 0 }
let pendingOpen = -1
let returnFocus: number | null = null
let autoActive: number | null = null
let autoLast: number | null = null
let autoplayTimer = 0
let closeTimer = 0
let closing = false
let inView = true
let previousOverflow = ''

function focusVisible() {
  return Boolean(stageEl.value?.querySelector('[data-dish]:focus-visible'))
}

function paintPlate(i: number) {
  const g = geo.value
  const button = plateEls[i]
  if (!g || !button) return
  const q = pose(g, sim.offset, i)
  const e = sim.lift[i] ?? 0
  button.style.transform = `translate3d(${(q.x - g.d / 2).toFixed(2)}px,${(q.y - (g.d * TILT) / 2).toFixed(2)}px,0) scale(${q.k.toFixed(4)})`
  const z = i === active.value ? 2000 : 100 + Math.round(q.y)
  if (sim.z[i] !== z) {
    sim.z[i] = z
    button.style.zIndex = String(z)
  }
  const lane = q.depth >= 0.5 ? 'front' : 'back'
  if (sim.lane[i] !== lane) {
    sim.lane[i] = lane
    button.dataset.lane = lane
  }
  const lift = liftEls[i]
  if (lift) {
    lift.style.transform = `translateY(${(LIFT_Y * e).toFixed(3)}%) scale(${(1 + LIFT_SCALE * e).toFixed(4)})`
  }
  const shade = shadeEls[i]
  if (shade) {
    shade.style.opacity = (BACK_SHADE * clamp(1 - q.depth, 0, 1) * (1 - 0.7 * clamp(e, 0, 1))).toFixed(3)
  }
  const shadow = shadowEls[i]
  if (shadow) {
    shadow.style.transform = `translate3d(0,${(g.d * TILT * 0.05 * e).toFixed(2)}px,0) scale(${(1 + 0.14 * e).toFixed(3)})`
    shadow.style.opacity = (1 - 0.5 * clamp(e, 0, 1)).toFixed(3)
  }
  const anchor = anchorEls[i]
  if (anchor) {
    anchor.style.transform = `scale(${(1 / (q.k * (1 + LIFT_SCALE * e))).toFixed(4)})`
  }
}

function paintBelt() {
  const g = geo.value
  if (!g) return
  seamEl.value?.setAttribute('d', slatPath(g, sim.offset, 0))
  glintEl.value?.setAttribute('d', slatPath(g, sim.offset, -Math.max(1.4, g.d * 0.024)))
  const c = centerOf(g, sim.offset)
  if (c !== sim.center) {
    sim.center = c
    center.value = c
  }
}

function paintAll() {
  for (let i = 0; i < plateCount.value; i++) paintPlate(i)
  paintBelt()
}

function hitTest(px: number, py: number) {
  const g = geo.value
  if (!g) return null
  let best: number | null = null
  let bestY = -Infinity
  for (let i = 0; i < plateCount.value; i++) {
    const q = pose(g, sim.offset, i)
    const e = clamp(sim.lift[i] ?? 0, 0, 1.2)
    const grow = (1 + LIFT_SCALE * e) * (i === active.value ? 1.1 : 1)
    const rx = (g.d * q.k * grow) / 2
    const ry = (g.d * TILT * q.k * grow) / 2
    const dx = (px - q.x) / rx
    const dy = (py - (q.y + (LIFT_Y / 100) * g.d * TILT * q.k * e)) / ry
    if (dx * dx + dy * dy > 1) continue
    if (i === active.value) return i
    if (q.y > bestY) {
      best = i
      bestY = q.y
    }
  }
  return best
}

function handleHover(hit: number | null) {
  const current = active.value
  if (hit === current) {
    if (hit !== null && autoActive === hit) {
      autoActive = null
      playing.value = false
    }
    return
  }
  if (hit !== null) {
    stop()
    setActive(hit)
    return
  }
  if (current !== null && current !== autoActive && !focusVisible()) setActive(null)
}

function tick(now: number) {
  sim.raf = 0
  const g = geo.value
  if (!g || !sim.visible) {
    sim.last = 0
    return
  }
  const dt = sim.last ? clamp((now - sim.last) / 1000, 0, 0.25) : 1 / 60
  sim.last = now
  const steps = Math.max(1, Math.ceil(dt / 0.017))
  const h = dt / steps
  const stopped = paused.value || active.value !== null || openIndex.value !== null
  const cruise = reduced.value ? 0 : Math.max(0, props.speed)
  for (let step = 0; step < steps; step++) {
    if (sim.mode === SEEK) {
      const w = 5.6
      sim.v += (w * w * (sim.target - sim.offset) - 2 * w * sim.v) * h
      sim.offset += sim.v * h
      if (Math.abs(sim.target - sim.offset) < 0.3 && Math.abs(sim.v) < 4) {
        sim.offset = sim.target
        sim.v = 0
        sim.mode = RUN
      }
    } else if (sim.mode === RUN) {
      if (stopped) {
        sim.v *= Math.exp(-7.2 * h)
        if (Math.abs(sim.v) < 0.02) sim.v = 0
      } else {
        let e = sim.v - cruise
        if (Math.abs(e) > Math.max(6, cruise * 0.5)) {
          e = Math.sign(e) * Math.max(0, Math.abs(e) * Math.exp(-2.4 * h) - 90 * h)
        } else {
          e *= Math.exp(-3.4 * h)
        }
        sim.v = cruise + (Math.abs(e) < 0.01 ? 0 : e)
      }
      sim.offset += sim.v * h
    }
    for (let i = 0; i < plateCount.value; i++) {
      const goal = i === active.value ? 1 : 0
      if (reduced.value) {
        sim.lift[i] = goal
        sim.vlift[i] = 0
        continue
      }
      const x = sim.lift[i] ?? 0
      const v = (sim.vlift[i] ?? 0) + (330 * (goal - x) - 23 * (sim.vlift[i] ?? 0)) * h
      sim.lift[i] = x + v * h
      sim.vlift[i] = v
    }
  }
  let busy = sim.mode !== RUN || sim.v !== 0 || (!stopped && cruise > 0)
  for (let i = 0; i < plateCount.value; i++) {
    const goal = i === active.value ? 1 : 0
    if (Math.abs(goal - (sim.lift[i] ?? 0)) < 0.002 && Math.abs(sim.vlift[i] ?? 0) < 0.02) {
      sim.lift[i] = goal
      sim.vlift[i] = 0
    } else {
      busy = true
    }
  }
  if (sim.inside && !sim.lock && sim.mode === RUN && openIndex.value === null && pointer.id < 0 && Math.abs(sim.v) > 0.3) {
    const hit = hitTest(sim.px, sim.py)
    if (hit !== null && hit !== active.value) handleHover(hit)
  }
  paintAll()
  if (busy) sim.raf = requestAnimationFrame(tick)
  else sim.last = 0
}

function kick() {
  if (sim.raf || !sim.visible) return
  sim.last = 0
  sim.raf = requestAnimationFrame(tick)
}

function setActive(next: number | null) {
  if (active.value === next) return
  active.value = next
  kick()
}

function stop() {
  playing.value = false
  sim.touched = true
  if (sim.mode === SEEK) sim.mode = RUN
  const auto = autoActive
  if (auto !== null) {
    autoActive = null
    if (active.value === auto) setActive(null)
  }
}

function seekTo(index: number) {
  const g = geo.value
  if (!g) return
  const base = g.s / 2 + index * g.pitch
  sim.target = base + Math.round((sim.offset - base) / g.l) * g.l
  if (reduced.value) {
    sim.offset = sim.target
    sim.v = 0
    sim.mode = RUN
    paintAll()
    return
  }
  sim.mode = SEEK
  kick()
}

function go(index: number, focus: boolean) {
  const n = plateCount.value
  if (n === 0) return
  const next = ((index % n) + n) % n
  stop()
  if (focus) plateEls[next]?.focus({ preventScroll: true })
  setActive(next)
  seekTo(next)
}

function togglePause() {
  stop()
  paused.value = !paused.value
  if (!paused.value && active.value !== null && !focusVisible() && !sim.inside) setActive(null)
  kick()
}

function openDish(index: number) {
  stop()
  setActive(index)
  sim.v = 0
  sim.mode = RUN
  paintBelt()
  openIndex.value = index
}

function closeDish() {
  openIndex.value = null
  kick()
}

function finishClose() {
  window.clearTimeout(closeTimer)
  document.body.style.overflow = previousOverflow
  const idx = openIndex.value
  if (idx !== null) returnFocus = idx
  openIndex.value = null
  lifted.value = null
  closing = false
  added.value = false
  kick()
}

function dismissDish() {
  if (closing) return
  closing = true
  shown.value = false
  const figure = figureEl.value
  const idx = openIndex.value
  const to = idx === null ? null : liftEls[idx]?.getBoundingClientRect() ?? null
  if (!figure || !to || reduced.value || to.width === 0) {
    finishClose()
    return
  }
  const from = figure.getBoundingClientRect()
  const sx = to.width / from.width
  const sy = to.height / from.height
  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  const animation = figure.animate(
    [
      { transform: 'none' },
      {
        transform: `translate(${dx * 0.58}px, ${dy * 0.58 - 36}px) scale(${(sx + 1) / 2}, ${(sy + 1) / 2})`,
        offset: 0.55,
      },
      { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
    ],
    { duration: 540, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' }
  )
  animation.onfinish = finishClose
}

async function addToCart() {
  const item = openItem.value
  if (!item || added.value || closing) return
  try {
    const detail = await storefrontApi.catalog.getProductBySlug(item.slug)
    if (detail.addons.length > 0) {
      finishClose()
      menuStore.openProductModal(item.slug)
      return
    }
    cartStore.addItem(detail, 1, [])
    receiptStore.print({
      title: detail.name,
      detail: `${toPersianDigits(1)} عدد`,
      figure: formatToman(detail.price),
      action: { label: 'مشاهده سبد', target: 'cart' },
    })
    added.value = true
    closeTimer = window.setTimeout(dismissDish, reduced.value ? 0 : 450)
  } catch (err: any) {
    toast.error(err?.message || 'امکان افزودن محصول وجود ندارد')
  }
}

function local(event: PointerEvent) {
  const box = stageEl.value?.getBoundingClientRect()
  return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) }
}

function onPointerDown(event: PointerEvent) {
  const g = geo.value
  if (event.button !== 0 || !g) return
  const at = local(event)
  const hit = hitTest(at.x, at.y)
  pendingOpen = -1
  pointer.id = event.pointerId
  pointer.index = hit ?? -1
  pointer.x = event.clientX
  pointer.y = event.clientY
  pointer.moved = false
  pointer.start = sim.offset
  pointer.lane = at.y >= g.ym ? 1 : -1
  pointer.lastX = event.clientX
  pointer.lastT = event.timeStamp
  pointer.v = 0
}

function onPointerMove(event: PointerEvent) {
  const stage = stageEl.value
  const g = geo.value
  if (!stage || !g) return
  const at = local(event)
  if (event.pointerType === 'mouse') {
    sim.px = at.x
    sim.py = at.y
    sim.inside = true
  }
  if (pointer.id === event.pointerId) {
    const dx = event.clientX - pointer.x
    const now = event.timeStamp
    if (!pointer.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(event.clientY - pointer.y)) {
      pointer.moved = true
      stop()
      setActive(null)
      sim.mode = DRAG
      if (stage.isConnected) stage.setPointerCapture(event.pointerId)
    }
    if (pointer.moved) {
      const v = (event.clientX - pointer.lastX) / Math.max(1, now - pointer.lastT)
      pointer.v = pointer.v * 0.6 + v * 0.4
      pointer.lastX = event.clientX
      pointer.lastT = now
      const scale = pointer.lane > 0 ? 1 : 1 / g.kb
      sim.offset = pointer.start - pointer.lane * dx * scale
      sim.v = reduced.value ? 0 : -pointer.lane * pointer.v * 1000 * scale
      kick()
    }
    return
  }
  if (event.pointerType !== 'mouse' || openIndex.value !== null) return
  if (sim.lock) {
    if (Math.hypot(at.x - sim.lockX, at.y - sim.lockY) < 4) return
    sim.lock = false
  }
  handleHover(hitTest(at.x, at.y))
}

function finishPointer(event: PointerEvent, cancelled: boolean) {
  if (pointer.id !== event.pointerId) return
  const stage = stageEl.value
  if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId)
  const p = { ...pointer }
  pointer.id = -1
  if (sim.mode === DRAG) {
    sim.mode = RUN
    const carry = Math.exp(-Math.max(0, event.timeStamp - p.lastT) / 70)
    sim.v = reduced.value ? 0 : clamp(sim.v * carry, -1400, 1400)
    if (event.pointerType === 'mouse') {
      const at = local(event)
      sim.lock = true
      sim.lockX = at.x
      sim.lockY = at.y
    }
    kick()
    return
  }
  if (cancelled || p.moved) return
  const touch = event.pointerType !== 'mouse'
  if (p.index < 0) {
    if (touch && active.value !== null) {
      stop()
      setActive(null)
    }
    return
  }
  stop()
  if (touch && active.value !== p.index) setActive(p.index)
  else pendingOpen = p.index
}

function onPointerUp(event: PointerEvent) {
  finishPointer(event, false)
}

function onPointerCancel(event: PointerEvent) {
  finishPointer(event, true)
}

function onPointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  sim.inside = false
  sim.lock = false
  const current = active.value
  if (pointer.id < 0 && openIndex.value === null && current !== null && current !== autoActive && !focusVisible()) {
    setActive(null)
  }
}

function onStageBlur(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if ((next && stageEl.value?.contains(next)) || openIndex.value !== null || sim.inside) return
  const current = active.value
  if (current !== null && current !== autoActive) setActive(null)
}

function onPlateFocus(i: number) {
  if (pointer.id >= 0) return
  stop()
  setActive(i)
}

function onPlateClick(event: MouseEvent, i: number) {
  const pending = pendingOpen
  pendingOpen = -1
  if (event.detail === 0 || pending === i) openDish(i)
}

function onKeyDown(event: KeyboardEvent) {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
  if (plateCount.value === 0) return
  event.preventDefault()
  const own = (event.target as HTMLElement).closest('[data-dish]')?.getAttribute('data-dish')
  const from = own != null ? Number(own) : active.value ?? center.value
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? plateCount.value - 1 : from + (event.key === 'ArrowRight' ? 1 : -1)
  go(next, true)
}

function onDialogKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    dismissDish()
    return
  }
  if (event.key !== 'Tab') return
  const focusables = Array.from(
    dialogEl.value?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])') ?? []
  )
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (!first || !last) return
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

function onVisibilityChange() {
  const visible = inView && !document.hidden
  if (visible === sim.visible) return
  sim.visible = visible
  if (visible) {
    kick()
  } else if (sim.raf) {
    cancelAnimationFrame(sim.raf)
    sim.raf = 0
    sim.last = 0
  }
}

function showNext() {
  const g = geo.value
  if (!g || plateCount.value === 0) return
  const last = autoLast
  const index = last === null ? centerOf(g, sim.offset + Math.max(0, props.speed) * 0.25) : (last + 1) % plateCount.value
  autoLast = index
  autoActive = index
  setActive(index)
  seekTo(index)
  autoplayTimer = window.setTimeout(() => {
    if (autoActive === index) {
      autoActive = null
      if (active.value === index) setActive(null)
    }
    autoplayTimer = window.setTimeout(showNext, Math.max(300, props.interval - HOLD))
  }, HOLD)
}

let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let mediaQuery: MediaQueryList | null = null

function onMediaChange() {
  reduced.value = mediaQuery?.matches ?? false
}

onMounted(() => {
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reduced.value = mediaQuery.matches
  mediaQuery.addEventListener('change', onMediaChange)

  const section = sectionEl.value
  const stage = stageEl.value
  if (section && stage) {
    const measure = () => {
      sectionW.value = Math.round(section.clientWidth)
      stageW.value = Math.round(stage.clientWidth)
    }
    measure()
    resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(section)
    resizeObserver.observe(stage)
    if (typeof IntersectionObserver === 'function') {
      intersectionObserver = new IntersectionObserver(entries => {
        inView = entries.some(entry => entry.isIntersecting)
        onVisibilityChange()
      })
      intersectionObserver.observe(section)
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  onVisibilityChange()
})

onBeforeUnmount(() => {
  if (sim.raf) cancelAnimationFrame(sim.raf)
  sim.raf = 0
  sim.last = 0
  window.clearTimeout(autoplayTimer)
  window.clearTimeout(closeTimer)
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  mediaQuery?.removeEventListener('change', onMediaChange)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (openIndex.value !== null) document.body.style.overflow = previousOverflow
})

watch(
  geo,
  g => {
    if (!g) return
    if (!sim.init) {
      sim.init = true
      sim.offset = g.s / 2 - Math.min(Math.max(0, props.speed) * 1.62, g.pitch * 0.45)
      sim.v = reduced.value || paused.value ? 0 : Math.max(0, props.speed)
    } else if (sim.l > 0 && sim.l !== g.l) {
      const f = g.l / sim.l
      sim.offset *= f
      sim.target *= f
    }
    if (reduced.value) {
      sim.v = 0
      if (sim.mode !== DRAG) sim.mode = RUN
      if (!sim.touched) sim.offset = g.s / 2
    }
    sim.l = g.l
    sim.z = []
    sim.lane = []
    paintAll()
    kick()
  },
  { flush: 'post' }
)

watch([active, paused, openIndex, reduced, () => props.speed], () => kick())

watch(
  [playing, reduced, paused, openIndex, plateCount, geo, () => props.interval],
  () => {
    window.clearTimeout(autoplayTimer)
    if (
      !playing.value ||
      reduced.value ||
      paused.value ||
      openIndex.value !== null ||
      plateCount.value === 0 ||
      !geo.value
    ) {
      return
    }
    autoplayTimer = window.setTimeout(showNext, autoLast === null ? 1600 : Math.max(300, props.interval - HOLD))
  },
  { immediate: true }
)

watch(openIndex, async index => {
  if (index !== null) {
    added.value = false
    shown.value = false
    closing = false
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    await nextTick()
    closeBtnEl.value?.focus({ preventScroll: true })
    const figure = figureEl.value
    const from = liftEls[index]?.getBoundingClientRect() ?? null
    lifted.value = index
    if (figure && from && !reduced.value && from.width > 0) {
      const to = figure.getBoundingClientRect()
      const sx = from.width / to.width
      const sy = from.height / to.height
      const dx = from.left + from.width / 2 - (to.left + to.width / 2)
      const dy = from.top + from.height / 2 - (to.top + to.height / 2)
      const rise = Math.min(120, Math.abs(dy) * 0.3 + 40)
      figure.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
          {
            transform: `translate(${dx * 0.42}px, ${dy * 0.42 - rise}px) scale(${((sx + 1) / 2) * 1.05}, ${((sy + 1) / 2) * 1.05}) rotate(${dx > 0 ? -6 : 6}deg)`,
            offset: 0.5,
          },
          { transform: 'none' },
        ],
        { duration: 680, easing: 'cubic-bezier(.22,.85,.3,1)' }
      )
    }
    requestAnimationFrame(() => {
      shown.value = true
    })
    return
  }
  if (returnFocus !== null) {
    const target = returnFocus
    returnFocus = null
    await nextTick()
    plateEls[target]?.focus({ preventScroll: true })
  }
})
</script>

<template>
  <section
    ref="sectionEl"
    class="pizza-conveyor relative isolate w-full overflow-hidden bg-[var(--color-brand-black)] text-white"
    :style="themeStyle"
    :data-active="active ?? ''"
    :data-paused="paused || undefined"
  >
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 -z-10"
      style="background: radial-gradient(64% 52% at 50% 56%, rgba(245, 158, 11, 0.07), transparent 72%)"
    />

    <div
      ref="stageEl"
      data-stage
      role="group"
      aria-roledescription="میز گردان"
      aria-label="میز گردان پیشنهادهای ویژه"
      class="relative w-full touch-pan-y select-none"
      :style="{ height: (geo ? geo.height : 300) + 'px', overflowX: 'clip' }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @pointerleave="onPointerLeave"
      @blur="onStageBlur"
      @keydown="onKeyDown"
    >
      <div v-if="geo" aria-hidden="true" class="pointer-events-none absolute inset-x-0" :style="counterStyle" />

      <div aria-hidden="true" class="pointer-events-none absolute inset-0">
        <svg
          v-if="geo && paths"
          class="absolute left-0 top-0 overflow-visible"
          :width="geo.width"
          :height="geo.height"
          :viewBox="`0 0 ${geo.width} ${geo.height}`"
          focusable="false"
        >
          <defs>
            <filter :id="`${uid}-soft`" x="-10%" y="-30%" width="120%" height="160%">
              <feGaussianBlur :stdDeviation="softBlur" />
            </filter>
            <linearGradient :id="`${uid}-island`" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" style="stop-color: var(--pc-island)" />
              <stop offset="1" style="stop-color: var(--pc-island-low)" />
            </linearGradient>
          </defs>
          <path
            :d="paths.outer"
            :transform="`translate(0 ${plateSide + (geo.d * 0.07).toFixed(1)})`"
            fill="black"
            class="opacity-[0.55]"
            :filter="`url(#${uid}-soft)`"
          />
          <path
            :d="`${paths.outer}${paths.inner}`"
            fill-rule="evenodd"
            :transform="`translate(0 ${plateSide.toFixed(1)})`"
            style="fill: var(--pc-belt-side)"
          />
          <path :d="`${paths.outer}${paths.inner}`" fill-rule="evenodd" style="fill: var(--pc-belt)" />
          <path
            ref="seamEl"
            fill="none"
            stroke="black"
            :stroke-opacity="0.55"
            :stroke-width="Math.max(1, geo.d * 0.013)"
            stroke-linecap="round"
          />
          <path
            ref="glintEl"
            fill="none"
            stroke="white"
            :stroke-opacity="0.13"
            :stroke-width="Math.max(0.8, geo.d * 0.009)"
            stroke-linecap="round"
          />
          <path :d="paths.outer" fill="none" style="stroke: var(--pc-rail)" :stroke-width="Math.max(2, geo.d * 0.026)" />
          <path
            :d="paths.outer"
            fill="none"
            stroke="white"
            :stroke-opacity="0.28"
            :stroke-width="Math.max(0.8, geo.d * 0.008)"
            transform="translate(0 -0.8)"
          />
          <path :d="paths.inner" fill="none" style="stroke: var(--pc-rail)" :stroke-width="Math.max(1.6, geo.d * 0.02)" />
          <path
            :d="paths.inner"
            fill="none"
            stroke="white"
            :stroke-opacity="0.2"
            :stroke-width="Math.max(0.8, geo.d * 0.008)"
            transform="translate(0 -0.7)"
          />
          <path :d="paths.island" style="fill: var(--pc-island-wall)" />
          <path :d="paths.island" :transform="`translate(0 ${(-plateSide * 0.6).toFixed(1)})`" :fill="`url(#${uid}-island)`" />
          <path
            :d="paths.island"
            :transform="`translate(0 ${(-plateSide * 0.6 - 0.6).toFixed(1)})`"
            fill="none"
            stroke="white"
            :stroke-opacity="0.22"
            :stroke-width="Math.max(0.8, geo.d * 0.008)"
          />
        </svg>
      </div>

      <button
        v-for="(plate, i) in beltItems"
        :key="plate.key"
        :ref="el => setPlateEl(i, el)"
        type="button"
        :data-dish="i"
        :data-active="active === i || undefined"
        :tabindex="i === roving ? 0 : -1"
        :aria-label="`${plate.product.name}، ${formatToman(plate.product.price)}`"
        :aria-describedby="`${uid}-caption`"
        aria-haspopup="dialog"
        :aria-current="active === i || undefined"
        class="absolute left-0 top-0 cursor-pointer rounded-[50%] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-accent-yellow)]"
        :style="{
          width: (geo?.d ?? 100) + 'px',
          height: ((geo?.d ?? 100) * TILT) + 'px',
          visibility: lifted === i ? 'hidden' : undefined,
        }"
        @focus="onPlateFocus(i)"
        @click="onPlateClick($event, i)"
      >
        <span aria-hidden="true" class="pointer-events-none absolute inset-0 opacity-70">
          <span
            :ref="el => setShadowEl(i, el)"
            class="absolute inset-x-[5%] bottom-[-9%] top-[16%] rounded-[50%] bg-black"
            :style="{ filter: `blur(${shadowBlur}px)` }"
          />
        </span>
        <span :ref="el => setLiftEl(i, el)" class="absolute inset-0">
          <span aria-hidden="true" class="absolute inset-[3%] overflow-hidden rounded-[50%]">
            <LazyImage
              :src="plate.product.image_url || ''"
              rounded="full"
              dark-skeleton
              class="h-full w-full"
              img-class="h-full w-full object-cover"
              alt=""
            />
          </span>
          <span
            :ref="el => setShadeEl(i, el)"
            aria-hidden="true"
            class="pointer-events-none absolute inset-[3%] rounded-[50%] bg-black"
            :style="{ opacity: 0 }"
          />
          <span
            aria-hidden="true"
            class="pointer-events-none absolute -inset-[1%] rounded-[50%] border-2"
            :style="{ borderColor: tierColor(tierOf(plate.product.price)) }"
          />
          <span
            :ref="el => setAnchorEl(i, el)"
            aria-hidden="true"
            class="pointer-events-none absolute left-1/2 top-0 size-0"
          >
            <span
              class="absolute bottom-[7px] left-0 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-[var(--color-brand-black-deep)] px-2.5 py-1 text-[11px] font-bold leading-none text-white shadow-[0_6px_16px_-6px_rgba(0,0,0,0.85)] transition-[opacity,translate] duration-300 motion-reduce:transition-none"
              :class="active === i && lifted !== i ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'"
            >
              <span class="size-1.5 rounded-full" :style="{ backgroundColor: tierColor(tierOf(plate.product.price)) }" />
              {{ plate.product.name }}
              <span class="tabular-nums text-white/55">{{ formatToman(plate.product.price) }}</span>
            </span>
          </span>
        </span>
      </button>
    </div>

    <div class="relative z-10 flex flex-col items-center gap-3 px-4 pb-9">
      <div v-if="plateCount > 1" class="flex items-center justify-center gap-1.5">
        <button
          type="button"
          aria-label="ظرف قبلی"
          class="inline-flex size-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent-yellow)] active:scale-[0.97] motion-reduce:transition-none"
          @click="go((active ?? center) - 1, false)"
        >
          <ChevronRight :size="16" aria-hidden="true" />
        </button>
        <button
          type="button"
          :aria-label="paused ? 'ادامه حرکت میز' : 'توقف حرکت میز'"
          :aria-pressed="paused"
          class="inline-flex size-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent-yellow)] active:scale-[0.97] motion-reduce:transition-none"
          @click="togglePause"
        >
          <Play v-if="paused" :size="14" fill="currentColor" aria-hidden="true" />
          <Pause v-else :size="14" fill="currentColor" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="ظرف بعدی"
          class="inline-flex size-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent-yellow)] active:scale-[0.97] motion-reduce:transition-none"
          @click="go((active ?? center) + 1, false)"
        >
          <ChevronLeft :size="16" aria-hidden="true" />
        </button>
      </div>

      <div
        :id="`${uid}-caption`"
        aria-live="polite"
        class="min-h-[3.5rem] max-w-xl px-2 text-center"
      >
        <p v-if="activeItem" class="text-sm font-bold text-white">
          {{ activeItem.name }}
          <span class="font-normal tabular-nums text-white/55">· {{ formatToman(activeItem.price) }}</span>
        </p>
        <p v-else class="text-xs leading-relaxed text-white/55">{{ caption }}</p>
        <p v-if="activeItem?.description" class="mt-1 line-clamp-2 text-[13px] leading-snug text-white/65">
          {{ activeItem.description }}
        </p>
      </div>

      <ul
        v-if="legend.length > 1"
        aria-hidden="true"
        class="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-[11px] tabular-nums text-white/55"
      >
        <li v-for="entry in legend" :key="entry.tier" class="inline-flex items-center gap-1.5">
          <span
            class="size-2.5 rounded-full border-2 bg-transparent"
            :style="{ borderColor: tierColor(entry.tier) }"
          />
          {{ entry.label }}
        </li>
      </ul>
    </div>

    <Teleport to="body">
      <div
        v-if="openItem"
        ref="dialogEl"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${uid}-dish-title`"
        class="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto p-4 sm:p-8"
        @keydown="onDialogKeydown"
      >
        <div
          aria-hidden="true"
          class="absolute inset-0 bg-[#0B0B0B]/80 backdrop-blur-md transition-opacity duration-300 motion-reduce:transition-none"
          :class="shown ? 'opacity-100' : 'opacity-0'"
          @click="dismissDish"
        />
        <div class="relative grid w-full max-w-[52rem] items-center gap-6 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] sm:gap-10 sm:p-8">
          <div
            aria-hidden="true"
            class="absolute inset-0 rounded-[2rem] border border-white/10 bg-[var(--color-brand-black)] shadow-[0_32px_80px_-24px_rgba(0,0,0,0.85)] transition-[opacity,scale] duration-300 motion-reduce:transition-none"
            :class="shown ? 'scale-100 opacity-100' : 'scale-[0.97] opacity-0'"
          />
          <button
            ref="closeBtnEl"
            type="button"
            class="absolute end-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-white/60 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent-yellow)]"
            @click="dismissDish"
          >
            بستن
            <X :size="14" aria-hidden="true" />
          </button>
          <div ref="figureEl" class="relative mx-auto aspect-square w-full max-w-[min(42vh,22rem)]">
            <span
              aria-hidden="true"
              class="absolute inset-x-[8%] bottom-[-4%] top-[14%] rounded-full bg-black opacity-60 blur-2xl"
            />
            <div
              class="relative h-full w-full overflow-hidden rounded-full border-[3px]"
              :style="{ borderColor: tierColor(openTier) }"
            >
              <LazyImage
                :src="openItem.image_url || ''"
                img-class="h-full w-full object-cover"
                dark-skeleton
                :alt="openItem.name"
              />
            </div>
          </div>
          <div
            class="relative flex flex-col gap-3 text-center transition-[opacity,translate] delay-150 duration-500 motion-reduce:transition-none sm:text-start"
            :class="shown ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'"
          >
            <p class="flex items-center justify-center gap-2 font-mono text-[11px] tracking-[0.2em] text-white/50 sm:justify-start">
              <span aria-hidden="true" class="size-2 rounded-full" :style="{ backgroundColor: tierColor(openTier) }" />
              <bdi>{{ openPosition }}</bdi>
            </p>
            <h3 :id="`${uid}-dish-title`" class="text-2xl font-black tracking-tight text-white sm:text-3xl">
              {{ openItem.name }}
            </h3>
            <p v-if="openItem.description" class="text-sm leading-relaxed text-white/65">
              {{ openItem.description }}
            </p>
            <ul class="flex flex-wrap justify-center gap-2 sm:justify-start">
              <li
                v-if="openItem.prep_time_minutes"
                class="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs text-white/70"
              >
                <Clock :size="12" aria-hidden="true" />
                {{ toPersianDigits(openItem.prep_time_minutes) }} دقیقه
              </li>
              <li class="rounded-full border border-white/15 px-3 py-1 text-xs text-white/70">
                {{ openItem.category.name }}
              </li>
              <li
                v-if="openItem.discount_percent > 0"
                class="rounded-full border border-[var(--color-accent-orange)]/50 bg-[var(--color-accent-orange)]/10 px-3 py-1 text-xs font-bold text-[var(--color-accent-yellow)]"
              >
                {{ toPersianDigits(openItem.discount_percent) }}٪ تخفیف
              </li>
            </ul>
            <div class="mt-2 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
              <p class="text-2xl font-black tabular-nums text-white">{{ formatToman(openItem.price) }}</p>
              <p v-if="openItem.compare_at_price" class="text-sm text-white/40 line-through tabular-nums">
                {{ formatToman(openItem.compare_at_price) }}
              </p>
              <GooeyButton variant="primary" size="md" :disabled="added" @click="addToCart">
                <Check v-if="added" :size="16" aria-hidden="true" />
                <Plus v-else :size="16" aria-hidden="true" />
                <span>{{ added ? 'به سبد اضافه شد' : 'افزودن به سبد' }}</span>
              </GooeyButton>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
