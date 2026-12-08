<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import type { CSSProperties } from 'vue'
import {
  DEFAULT_404_COPY,
  FACES,
  FACE_K,
  FOUR,
  NOTE,
  PENCIL,
  PERK,
  SITE,
  STORY,
  STROKES,
  TILT,
  ZERO,
  blobPath,
  brushOutline,
  bump,
  clamp,
  easeOut,
  easeOutBack,
  facePose,
  layout,
  lerp,
  mapPath,
  mixPose,
  poseAt,
  rng,
  seg,
  smooth,
  storyTime,
  sumWidth,
  textWidth,
} from '~/utils/scribbleStorm404'

const props = withDefaults(
  defineProps<{
    homeHref?: string
    brandLabel?: string
    logoSrc?: string
    title?: string
    message?: string
    linkLabel?: string
    height?: number | string
    class?: string
    style?: CSSProperties
  }>(),
  {
    homeHref: '/',
    brandLabel: DEFAULT_404_COPY.brand,
    logoSrc: '/favicon.png',
    title: DEFAULT_404_COPY.title,
    message: DEFAULT_404_COPY.message,
    linkLabel: DEFAULT_404_COPY.link,
    height: '100svh',
    class: '',
    style: undefined,
  },
)

const emit = defineEmits<{
  home: [event: MouseEvent]
}>()

const FONT_FAMILY = "'S4 Hand', 'Segoe Print', 'Comic Sans MS', cursive"
const NOTE_FONT_FAMILY = "'S4 Hand', 'IRANYekan', 'IRANYekanX', sans-serif"
const NOTE_FANTASY_FONT = "'S4 Fantasy', 'IRANYekan', 'IRANYekanX', sans-serif"
const INK = '#252a37'
const GRAPHITE = '#363c4c'
const PEN = '#1f2337'
const RED = '#b4412f'

const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
const rootRef = ref<HTMLDivElement | null>(null)
const els = new Map<string, Element>()

const reg = (k: string) => (n: unknown) => {
  if (n instanceof Element) {
    els.set(k, n)
  } else {
    els.delete(k)
  }
}

const registerDigitPath = (k: string) => (n: unknown) => {
  reg(k)(n)
  if (n instanceof SVGPathElement) {
    n.setAttribute('data-len', String(n.getTotalLength()))
  }
}

const size = ref<[number, number]>([0, 0])
const grain = ref('')

type Live = {
  px: number
  py: number
  tx: number
  ty: number
  pin: number
  on: number
  perk: number
  perkT: number
  focus: boolean
  face: number
  faceAt: number
}

const live: Live = {
  px: 0,
  py: 0,
  tx: 0,
  ty: 0,
  pin: 0,
  on: 0,
  perk: 0,
  perkT: 0,
  focus: false,
  face: 0,
  faceAt: -1,
}

let clock: Animation | null = null
let isReduced = false
let ro: ResizeObserver | null = null
let io: IntersectionObserver | null = null
let raf = 0
let visible = false
let isStarted = false
let mq: MediaQueryList | null = null

const L = computed(() => {
  const [w, h] = size.value
  return w > 0 && h > 0
    ? layout(w, h, { brand: props.brandLabel, title: props.title, message: props.message, link: props.linkLabel })
    : null
})

const geo = computed(() => {
  const cur = L.value
  if (!cur) return null
  const { cx, TW, DH, W: w, H: h } = cur
  const R = rng(11)
  const ex = TW * 0.53
  const ey = DH * 0.58
  const rim = (a: number) => 1 / Math.sqrt((Math.cos(a) / ex) ** 2 + (Math.sin(a) / ey) ** 2)
  const m = Math.min(w, h)

  let ang = R() * Math.PI * 2
  const streaks = Array.from({ length: 13 }, (_, i) => {
    ang += ((Math.PI * 2) / 13) * (0.45 + R() * 1.1)
    const a = ang
    const trail = R() < 0.35
    const r0 = rim(a) * (1.02 + R() * 0.1)
    const len = m * (trail ? 0.1 + R() * 0.12 : 0.1 + R() * 0.22)
    const wd = m * (R() < 0.3 ? 0.007 + R() * 0.004 : 0.012 + R() * 0.012)
    const blob = blobPath(rng(100 + i), wd * (trail ? 0.9 : 1.2 + R() * 0.7))
    const drops: { x: number; y: number; r: number; dt: number; fly: boolean }[] = []
    if (trail) {
      const k = 4 + Math.floor(R() * 4)
      for (let q = 0; q < k; q++) {
        const f = (q + 0.5) / k
        drops.push({
          x: len * f,
          y: (R() - 0.5) * wd * 1.4,
          r: wd * (0.18 + 0.42 * f) * (0.75 + R() * 0.5),
          dt: f * 0.2,
          fly: false,
        })
      }
    }
    const spray = 3 + Math.floor(R() * 4)
    for (let q = 0; q < spray; q++) {
      const sa = (R() - 0.5) * 2.2
      const sd = wd * (1.6 + R() * 4)
      drops.push({
        x: len + Math.cos(sa) * sd,
        y: Math.sin(sa) * sd,
        r: wd * (0.12 + R() * 0.3),
        dt: 0.2 + R() * 0.12,
        fly: true,
      })
    }
    const wob = (R() - 0.5) * wd * 1.2
    const body =
      'M 0 ' +
      (-wd * 0.12).toFixed(1) +
      ' C ' +
      (len * 0.35).toFixed(1) +
      ' ' +
      (-wd * 0.2 + wob).toFixed(1) +
      ' ' +
      (len * 0.7).toFixed(1) +
      ' ' +
      (-wd * 0.42 - wob).toFixed(1) +
      ' ' +
      len.toFixed(1) +
      ' ' +
      (-wd * 0.5).toFixed(1) +
      ' L ' +
      len.toFixed(1) +
      ' ' +
      (wd * 0.5).toFixed(1) +
      ' C ' +
      (len * 0.7).toFixed(1) +
      ' ' +
      (wd * 0.42 - wob).toFixed(1) +
      ' ' +
      (len * 0.35).toFixed(1) +
      ' ' +
      (wd * 0.2 + wob).toFixed(1) +
      ' 0 ' +
      (wd * 0.12).toFixed(1) +
      ' Z'
    return { a, r0, len, wd, blob, drops, body, trail, at: STORY.cross + 0.1 + R() * 0.4 }
  })

  const digitPaths = cur.digits.map((b, i) =>
    (i === 1 ? ZERO : FOUR).map((d) => mapPath(d, b, (TILT[i] ?? 0) * (cur.portrait ? 0.5 : 1))),
  )
  const bw = cur.sw * 1.3
  const brush = digitPaths.map((ps, di) =>
    ps.map((d, si) => brushOutline(d, bw, di * 3 + si * 1.7)),
  )
  const speck = Array.from({ length: 16 }, (_, i) => {
    const di = i % 3
    const b = cur.digits[di]!
    return {
      x: b.x + b.w * (0.05 + R() * 0.9),
      y: b.y + b.h * (0.05 + R() * 0.95),
      r: cur.sw * (0.06 + R() * 0.12),
      di,
    }
  })

  const drops = STROKES.flatMap(([di, si, t0], k) =>
    [0, 1].map((j) => {
      const src = cur.sums[(k + j) % cur.sums.length]!
      return {
        di,
        si,
        sx: clamp(src.x + (j - 0.5) * src.size * 1.6, 20, w - 20),
        sy: clamp(src.y - src.size * 0.35, 20, h - 20),
        t0: t0 - 0.42 + j * 0.07,
        bend: (R() - 0.5) * 0.6,
      }
    }),
  )

  const speed = Array.from({ length: cur.portrait ? 22 : 40 }, () => {
    const a = R() * Math.PI * 2
    const edgeD = Math.min(
      w / 2 / Math.abs(Math.cos(a) || 1e-6),
      h / 2 / Math.abs(Math.sin(a) || 1e-6),
    )
    const r0 = Math.max(rim(a) * 0.85, edgeD * (0.2 + R() * 0.7))
    const len = edgeD * (0.08 + R() * 0.26)
    const wd = m * (0.003 + R() * 0.009) * (0.45 + r0 / edgeD)
    const head = R() < 0.4
    const d =
      'M 0 0 Q ' +
      (len * 0.55).toFixed(1) +
      ' ' +
      (-wd * 0.45).toFixed(1) +
      ' ' +
      len.toFixed(1) +
      ' ' +
      (-wd * 0.5).toFixed(1) +
      (head
        ? ' A ' + (wd * 0.6).toFixed(1) + ' ' + (wd * 0.6).toFixed(1) + ' 0 1 1 '
        : ' L ') +
      len.toFixed(1) +
      ' ' +
      (wd * 0.5).toFixed(1) +
      ' Q ' +
      (len * 0.55).toFixed(1) +
      ' ' +
      (wd * 0.45).toFixed(1) +
      ' 0 0 Z'
    return { a, r0, len, d, op: 0.38 + R() * 0.32, at: STORY.cross + R() * 0.55 }
  })

  return { streaks, digitPaths, brush, bw, speck, drops, cx, speed }
})

const draw = () => {
  const cur = L.value
  const g = geo.value
  if (!cur || !g) return
  const t = isReduced
    ? STORY.end + 0.6
    : storyTime(clock && clock.currentTime != null ? Number(clock.currentTime) / 1000 : 0)

  const set = (k: string, attr: string, v: string | number) => {
    const n = els.get(k)
    if (n) n.setAttribute(attr, String(v))
  }
  const css = (k: string, prop: string, v: string) => {
    const n = els.get(k) as HTMLElement | SVGElement | undefined
    if (n) n.style.setProperty(prop, v)
  }

  const { cx, cy, W: w, H: h } = cur
  const idle = t > STORY.end ? t - STORY.end : 0
  const m = Math.min(w, h)
  const jolt = bump(t, STORY.cross + 0.1, STORY.cross + 0.9)
  const fearBase = smooth(seg(t, STORY.reveal + 1.25, STORY.reveal + 1.85))
  const live1 = !isReduced
  const fph = (t - STORY.reveal - 2.6 + 38) % 3.8
  const gust = live1 && t > STORY.reveal + 2.6 ? bump(fph, 0, 0.55) * fearBase : 0
  const settle = easeOut(seg(t, 0, 2.0))

  const zoom = 1 + (1 - settle) * 0.4
  const pvx = cur.ch.x
  const pvy = cur.ch.y - cur.DH * 0.25
  const par = live.on > 0.001 && !isReduced ? live.on : 0
  const ox = ((live.px / w) - 0.5) * -w * 0.016 * par + Math.sin(t * 53) * m * 0.004 * jolt
  const oy = ((live.py / h) - 0.5) * -h * 0.016 * par
  const left = pvx - (pvx - cur.plate.x) * zoom + ox
  const top = pvy - (pvy - cur.plate.y) * zoom + oy
  css('plate', 'left', left.toFixed(1) + 'px')
  css('plate', 'top', top.toFixed(1) + 'px')
  css('plate', 'width', (cur.plate.w * zoom).toFixed(1) + 'px')
  css('plate', 'height', (cur.plate.h * zoom).toFixed(1) + 'px')
  css('plate', 'transform-origin', (pvx - left).toFixed(1) + 'px ' + (pvy - top).toFixed(1) + 'px')
  css('plate', 'transform', 'rotate(' + (-(1 - settle) * 24).toFixed(2) + 'deg)')
  css('plate', 'opacity', smooth(seg(t, 0, 0.45)).toFixed(3))

  g.speed.forEach((s, i) => {
    const p = easeOut(seg(t, s.at, s.at + 0.32))
    set('sl' + i, 'transform', 'scale(' + Math.max(p, 0.0001).toFixed(3) + ' 1)')
  })

  g.streaks.forEach((s, i) => {
    const p = easeOut(seg(t, s.at, s.at + 0.3))
    const q = easeOutBack(seg(t, s.at + 0.18, s.at + 0.5))
    set('st' + i, 'transform', 'scale(' + Math.max(p, 0.0001).toFixed(3) + ' 1)')
    set(
      'sb' + i,
      'transform',
      'translate(' + s.len.toFixed(1) + ' 0) scale(' + Math.max(q, 0.0001).toFixed(3) + ')',
    )
    s.drops.forEach((d, j) => {
      const k = easeOut(seg(t, s.at + d.dt, s.at + d.dt + (d.fly ? 0.35 : 0.18)))
      const x = d.fly ? lerp(s.len, d.x, k) : d.x
      const y = d.fly ? d.y * k : d.y
      set(
        'sd' + i + '_' + j,
        'transform',
        'translate(' +
          x.toFixed(1) +
          ' ' +
          y.toFixed(1) +
          ') scale(' +
          Math.max(d.fly ? Math.min(1, k * 1.6) : easeOutBack(k), 0.0001).toFixed(3) +
          ')',
      )
    })
  })

  STROKES.forEach(([di, si, t0, t1]) => {
    const p = seg(t, t0, t1)
    const pe = p < 1 ? 1 - Math.pow(1 - p, 1.6) : 1
    set('d' + di + '_' + si, 'stroke-dashoffset', (1 - pe).toFixed(4))
    set('dm' + di + '_' + si, 'stroke-dashoffset', (1 - pe).toFixed(4))
  })

  g.speck.forEach((s, i) => {
    const st = STROKES.find((x) => x[0] === s.di)
    const p = st ? easeOutBack(seg(t, st[3] - 0.1, st[3] + 0.2)) : 1
    set('sp' + i, 'r', (s.r * p).toFixed(2))
  })

  g.drops.forEach((d, i) => {
    const path = els.get('d' + d.di + '_' + d.si) as SVGPathElement | undefined
    const p = seg(t, d.t0, d.t0 + 0.42)
    const node = els.get('dr' + i)
    if (!node || !path) return
    if (p <= 0 || p >= 1) {
      node.setAttribute('opacity', '0')
      return
    }
    const end = path.getPointAtLength(0)
    const k = smooth(p)
    const mx = (d.sx + end.x) / 2 + (end.y - d.sy) * d.bend
    const my = (d.sy + end.y) / 2 - (end.x - d.sx) * d.bend
    const x = (1 - k) * (1 - k) * d.sx + 2 * (1 - k) * k * mx + k * k * end.x
    const y = (1 - k) * (1 - k) * d.sy + 2 * (1 - k) * k * my + k * k * end.y
    node.setAttribute('opacity', (Math.min(1, p * 5) * (1 - seg(p, 0.85, 1))).toFixed(3))
    node.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')')
  })

  cur.fly.forEach((s, i) => {
    const d0 = 0.12 + i * 0.13
    const p = easeOut(seg(t, d0, d0 + 1.45))
    const ang = (1 - p) * -1.7
    const rad = 1 + (1 - p) * 1.0 + jolt * 0.03 + gust * 0.035
    const dx = s.x - cx
    const dy = s.y - cy
    let x = cx + (dx * Math.cos(ang) - dy * Math.sin(ang)) * rad
    let y = cy + (dx * Math.sin(ang) + dy * Math.cos(ang)) * rad
    let r = s.r - (1 - p) * 200
    if (!isReduced) {
      x += Math.sin(t * 0.55 + i * 1.3) * m * 0.006
      y += Math.cos(t * 0.47 + i * 1.7) * m * 0.006
      r += Math.sin(t * 0.37 + i) * 1.6 + gust * 7 * (i % 2 ? 1 : -1)
    }
    if (live.pin > 0.001) {
      const vx = x - live.px
      const vy = y - live.py
      const dd = Math.hypot(vx, vy) || 1
      const f = Math.pow(Math.max(0, 1 - dd / (Math.max(w, h) * 0.32)), 2) * live.pin
      x += (vx / dd) * f * m * 0.06
      y += (vy / dd) * f * m * 0.06
      r += f * 12 * (vx > 0 ? 1 : -1)
    }
    css(
      'fly' + i,
      'transform',
      'translate(' + (x - s.w / 2).toFixed(1) + 'px, ' + (y - s.h / 2).toFixed(1) + 'px) rotate(' + r.toFixed(2) + 'deg)',
    )
    css('fly' + i, 'opacity', smooth(p * 4).toFixed(3))
  })

  const phPencil = (idle + 3) % 4.3
  const tw =
    Math.sin(t * 30) * 3 * bump(t, STORY.tries + 0.2, STORY.tries + 0.9) +
    (idle > 0 && !isReduced ? Math.sin(phPencil * 26) * 4.5 * Math.exp(-phPencil * 5) : 0)
  const pc = cur.pencil
  css(
    'pencil',
    'transform',
    'translate(' +
      (pc.x - pc.w / 2 + tw * 0.6).toFixed(1) +
      'px, ' +
      (pc.y - pc.h / 2).toFixed(1) +
      'px) rotate(' +
      (PENCIL.rot + tw).toFixed(2) +
      'deg)',
  )
  css('pencil', 'opacity', smooth(seg(t, 0.2, 0.7)).toFixed(3))

  const write = (k: string, t0: number, t1: number, wd: number) =>
    set(k, 'width', (wd * smooth(seg(t, t0, t1)) + 0.01).toFixed(1))
  const dash = (k: string, t0: number, t1: number) =>
    set(k, 'stroke-dashoffset', (1 - easeOut(seg(t, t0, t1))).toFixed(3))

  cur.sums.forEach((sm, i) => {
    const t0 = STORY.tries + 0.1 + i * 0.8
    write('sw' + i, t0, t0 + 0.65, sumWidth(sm) + sm.size * 0.4)
    if (sm.strike) {
      dash('sx' + i, STORY.cross + (i ? 0.3 : 0), STORY.cross + (i ? 0.6 : 0.3))
    }
    set(
      'sg' + i,
      'opacity',
      (1 - smooth(seg(t, STORY.converge - 0.2 + i * 0.25, STORY.converge + 0.6 + i * 0.25))).toFixed(3),
    )
  })

  live.perk = lerp(live.perk, live.perkT, isReduced ? 1 : 0.14)
  let P = poseAt(t)
  const perk = live.perk
  if (perk > 0.001) P = mixPose(P, PERK, perk)
  const ch = cur.ch

  let sigh = 0
  if (idle > 0 && !isReduced) {
    const ph2 = (idle - 2.4 + 8.6 * 10) % 8.6
    sigh = ph2 < 1.8 ? Math.sin((ph2 / 1.8) * Math.PI) : 0
    sigh *= (1 - perk) * (1 - fearBase)
  }

  const fear = fearBase * (1 - perk)
  const shake =
    Math.sin(t * 57) * 2.2 * bump(t, STORY.cross + 0.15, STORY.converge - 0.3) +
    (live1 ? (Math.sin(t * 41) * 1.5 + Math.sin(t * 67) * 0.7) * fear : 0)
  const hop =
    -Math.sin(Math.PI * seg(t, STORY.reveal + 0.62, STORY.reveal + 1.02)) * 20 -
    perk * 6 -
    gust * 12 * (1 - perk)
  const breathe = idle > 0 && !isReduced ? Math.sin(idle * 1.6) * 0.012 : 0
  const swapSq = bump(t - live.faceAt, 0, 0.2) * 0.07
  const sq =
    P.sq +
    sigh * 0.06 +
    breathe +
    swapSq +
    (live1 ? Math.sin(t * 23) * 0.012 * fear : 0) -
    gust * 0.07 * (1 - perk)
  const intro = easeOutBack(seg(t, 0, 0.7))

  set(
    'blot',
    'transform',
    'translate(' +
      (ch.x + shake * ch.s).toFixed(1) +
      ' ' +
      ch.y.toFixed(1) +
      ') scale(' +
      (ch.s * (0.6 + 0.4 * intro)).toFixed(4) +
      ')',
  )
  const lean = P.lean + (live1 ? Math.sin(t * 1.7) * 5 : 0) * fear - gust * 6 * (1 - perk)
  set(
    'blot-body',
    'transform',
    'translate(0 ' +
      hop.toFixed(1) +
      ') rotate(' +
      lean.toFixed(2) +
      ') scale(' +
      (1 + sq * 0.6).toFixed(4) +
      ' ' +
      (1 - sq).toFixed(4) +
      ')',
  )
  set('shadow', 'transform', 'scale(' + (1 + hop / 220).toFixed(3) + ' 1)')

  const fi = isReduced ? 2 : facePose(t, perk, gust * (1 - perk), live1)
  if (fi !== live.face || t < live.faceAt) {
    live.face = fi
    live.faceAt = t
  }
  for (let i = 0; i < FACES.length; i++) set('face' + i, 'opacity', i === fi ? '1' : '0')

  const sweat = bump(t, STORY.cross + 0.2, STORY.converge + 0.1)
  for (let k = 0; k < 2; k++) {
    const ph = live1 ? (t * 0.55 + k * 0.5) % 1 : 0.3 + k * 0.3
    const on = Math.max(k === 0 ? sweat : 0, fear * bump(ph, 0, 1))
    const sx = k === 0 ? 78 : -84
    const y0 = k === 0 ? -172 : -150
    const travel = k === 0 && sweat > fear ? seg(t, STORY.cross + 0.2, STORY.converge + 0.1) : ph
    set('sweat' + k, 'opacity', Math.min(1, on * 1.4).toFixed(3))
    set(
      'sweat' + k,
      'transform',
      'translate(' +
        sx +
        ' ' +
        (y0 + travel * 34).toFixed(1) +
        ') scale(' +
        (0.75 + 0.35 * Math.min(1, travel * 2)).toFixed(3) +
        ')',
    )
  }

  const qs = [STORY.tries + 1.15, STORY.tries + 1.9, STORY.reveal + 0.15]
  const QP: [number, number, number][] = [
    [-118, -206, -14],
    [112, -232, 12],
    [-52, -286, -4],
  ]
  qs.forEach((q0, i) => {
    const p = easeOutBack(seg(t, q0, q0 + 0.3))
    const out = seg(t, q0 + 0.85, q0 + 1.1)
    const pop = Math.min(1, p) * (1 - out)
    const th = (live1 ? t * 1.9 : 0.6) + (i * Math.PI * 2) / 3
    const oxq = Math.cos(th) * 128
    const oyq = -262 + Math.sin(th) * 30
    const depth = 1.05 + 0.32 * Math.sin(th)
    const wob = live1 ? Math.sin(t * 6 + i) * 12 : 0
    const qp = QP[i]!
    const x = lerp(qp[0], oxq, fear)
    const y = lerp(qp[1] - out * 14, oyq, fear)
    const sc = lerp(Math.max(0.0001, p), depth, fear)
    const rot = lerp(qp[2], wob, fear)
    set('q' + i, 'opacity', Math.max(pop, fear * (0.55 + 0.45 * depth)).toFixed(3))
    set(
      'q' + i,
      'transform',
      'translate(' +
        x.toFixed(1) +
        ' ' +
        y.toFixed(1) +
        ') rotate(' +
        rot.toFixed(1) +
        ') scale(' +
        sc.toFixed(3) +
        ')',
    )
  })

  const cyc = live1 ? (t * 0.7) % 1 : 0.5
  const drawn = cyc < 0.5 ? easeOut(cyc / 0.5) : 1
  const gone = cyc < 0.5 ? 0 : easeOut((cyc - 0.5) / 0.5)
  set('tangle', 'stroke-dashoffset', (gone > 0 ? -gone : 1 - drawn).toFixed(3))
  set('tangleG', 'opacity', (fear * 0.95).toFixed(3))
  set('tangleG', 'transform', 'translate(-118 -262) rotate(' + (live1 ? t * 40 : 0).toFixed(1) + ') scale(1.5)')

  set('bang', 'opacity', Math.min(1, gust * 2.2 * (1 - perk)).toFixed(3))
  set(
    'bang',
    'transform',
    'translate(104 -250) rotate(12) scale(' + (0.6 + 0.6 * easeOutBack(Math.min(1, gust * 2))).toFixed(3) + ')',
  )

  const fizz = seg(t, STORY.reveal + 1.1, STORY.reveal + 1.5)
  const flick = fizz > 0 && fizz < 1 ? (Math.sin(fizz * 38) > 0 ? 1 : 0.25) : 1
  const bulbOn = Math.max(
    easeOutBack(seg(t, STORY.reveal + 0.62, STORY.reveal + 0.95)) *
      flick *
      (1 - seg(t, STORY.reveal + 1.45, STORY.reveal + 1.7)),
    perk,
  )
  set('bulb', 'transform', 'translate(70 -262) scale(' + Math.max(0.0001, bulbOn).toFixed(3) + ')')
  set('bulb', 'opacity', clamp(bulbOn * 2, 0, 1).toFixed(3))

  const puff = sigh > 0 ? seg((idle - 2.4 + 86) % 8.6, 0.3, 1.8) : 0
  set('puff', 'opacity', (bump(puff, 0, 1) * 0.9).toFixed(3))
  set(
    'puff',
    'transform',
    'translate(' + (26 + puff * 40).toFixed(1) + ' ' + (-66 - puff * 36).toFixed(1) + ') scale(' + (0.5 + puff * 0.6).toFixed(3) + ')',
  )

  const np = live.focus ? 1 : easeOutBack(seg(t, STORY.note, STORY.note + 0.45))
  const nIn = live.focus ? 1 : seg(t, STORY.note, STORY.note + 0.035)
  css(
    'note',
    'transform',
    'translateY(' + ((1 - np) * -26).toFixed(1) + 'px) rotate(' + (cur.note.r + (1 - np) * -6).toFixed(2) + 'deg)',
  )
  css('note', 'opacity', nIn.toFixed(3))
  css('note', 'pointer-events', nIn > 0.5 ? 'auto' : 'none')

  const reveal = (k: string, t0: number, t1: number) => {
    const p = live.focus ? 1 : smooth(seg(t, t0, t1))
    css(k, 'clip-path', 'inset(-30% -4% -30% ' + ((1 - p) * 102).toFixed(1) + '%)')
  }
  reveal('nb', STORY.note + 0.15, STORY.note + 0.55)
  reveal('nt', STORY.note + 0.35, STORY.note + 0.8)
  reveal('nm', STORY.note + 0.7, STORY.note + 1.25)
  reveal('nl', STORY.note + 1.15, STORY.note + 1.5)
  set(
    'nu',
    'stroke-dashoffset',
    (1 - (live.focus ? 1 : easeOut(seg(t, STORY.note + 1.45, STORY.note + 1.75)))).toFixed(3),
  )
}

const tick = () => {
  raf = 0
  live.on = lerp(live.on, live.pin > 0 ? 1 : 0, 0.08)
  live.px = lerp(live.px, live.tx, 0.12)
  live.py = lerp(live.py, live.ty, 0.12)
  draw()
  if (visible && !isReduced && !document.hidden) {
    raf = requestAnimationFrame(tick)
  }
}

const run = () => {
  if (!clock) return
  if (isReduced) {
    clock.pause()
    draw()
    return
  }
  if (visible && !document.hidden) {
    if (!isStarted) isStarted = true
    if (clock.playState !== 'running') clock.play()
    if (!raf) raf = requestAnimationFrame(tick)
  } else {
    clock.pause()
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
  }
}

const setupStage = () => {
  const el = rootRef.value
  if (!el || !L.value) return
  STROKES.forEach(([di, si]) => {
    const p = els.get('d' + di + '_' + si)
    if (p instanceof SVGPathElement) {
      p.setAttribute('data-len', String(p.getTotalLength()))
    }
  })
  if (!clock) {
    const a = el.animate([], { duration: 1e9, id: 'scribble-storm-404-clock' })
    a.pause()
    a.currentTime = 0
    clock = a
  }
  if (!io) {
    io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting)
      run()
    })
    io.observe(el)
  }
  draw()
  run()
}

watch([L, geo], setupStage, { flush: 'post' })

onMounted(() => {
  const el = rootRef.value
  if (!el) return

  const measure = () => {
    const r = el.getBoundingClientRect()
    const w = Math.round(r.width)
    const h = Math.round(r.height)
    if (size.value[0] !== w || size.value[1] !== h) {
      size.value = [w, h]
    }
  }
  measure()
  ro = new ResizeObserver(measure)
  ro.observe(el)

  const c = document.createElement('canvas')
  c.width = 180
  c.height = 180
  const g = c.getContext('2d')
  if (g) {
    const img = g.createImageData(180, 180)
    const R = rng(7)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = R()
      const fibre = R() < 0.012 ? 70 : 0
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v < 0.5 ? 60 : 255
      img.data[i + 3] = Math.round(v < 0.5 ? 9 + v * 10 + fibre : 10 + (v - 0.5) * 12)
    }
    g.putImageData(img, 0, 0)
    grain.value = 'url(' + c.toDataURL() + ')'
  }

  mq = window.matchMedia('(prefers-reduced-motion: reduce)')
  isReduced = mq.matches
  document.addEventListener('visibilitychange', run)
  mq.addEventListener('change', onMqChange)
})

const onMqChange = () => {
  if (mq) isReduced = mq.matches
  run()
}

onUnmounted(() => {
  ro?.disconnect()
  io?.disconnect()
  document.removeEventListener('visibilitychange', run)
  mq?.removeEventListener('change', onMqChange)
  if (raf) cancelAnimationFrame(raf)
  clock?.cancel()
  clock = null
})

const onMove = (e: PointerEvent) => {
  const target = e.currentTarget as HTMLElement | null
  if (!target) return
  const r = target.getBoundingClientRect()
  live.tx = e.clientX - r.left
  live.ty = e.clientY - r.top
  if (live.pin === 0) {
    live.px = live.tx
    live.py = live.ty
  }
  live.pin = e.pointerType === 'touch' ? 0 : 1
}

const onLeave = () => {
  live.pin = 0
}

const perkOn = (v: number, focus?: boolean) => {
  live.perkT = v
  if (focus !== undefined) live.focus = focus
  if (isReduced) draw()
}

const onLinkFocus = (e: FocusEvent) => {
  const el = e.currentTarget as HTMLElement | null
  perkOn(el?.matches(':focus-visible') ? 1 : 0, true)
}

const hideBrokenAsset = (e: Event) => {
  const img = e.currentTarget as HTMLImageElement | null
  if (img) img.style.visibility = 'hidden'
}

const rootStyle = computed<CSSProperties>(() => {
  const cur = L.value
  const spot = cur
    ? ((cur.ch.x / cur.W) * 100).toFixed(1) +
      '% ' +
      (((cur.ch.y - cur.DH * 0.3) / cur.H) * 100).toFixed(1) +
      '%'
    : '50% 45%'
  const bg =
    (grain.value ? grain.value + ' repeat, ' : '') +
    'radial-gradient(ellipse 42% 46% at ' +
    spot +
    ', rgba(255,252,240,.95), rgba(255,252,240,0) 70%), ' +
    'radial-gradient(ellipse 85% 80% at 50% 48%, rgba(0,0,0,0) 55%, rgba(52,60,78,.2) 100%), ' +
    'linear-gradient(160deg, #f5f3ed, #e6e2d8)'

  return {
    '--s4-paper': '#f1ebdf',
    '--s4-ink': INK,
    '--s4-graphite': GRAPHITE,
    '--s4-pen': PEN,
    '--s4-red': RED,
    height: typeof props.height === 'number' ? props.height + 'px' : props.height,
    background: bg,
    color: 'var(--s4-ink)',
    touchAction: 'pan-y',
    ...props.style,
  } as CSSProperties
})

const sumLayout = (sm: { text: string; size: number }) => {
  const wd = sumWidth(sm)
  const x0 = -wd / 2
  const parts = sm.text.split('÷')
  const a4 = parts.length > 1 ? textWidth(parts[0]!, sm.size) : 0
  const dW = sm.size * 0.42
  return { wd, x0, parts, a4, dW }
}
</script>

<template>
  <div
    ref="rootRef"
    dir="ltr"
    :class="['relative w-full overflow-hidden select-none', props.class]"
    :style="rootStyle"
    @pointermove="onMove"
    @pointerleave="onLeave"
  >
    <img
      v-if="L"
      :ref="reg('plate')"
      data-part="plate"
      :src="SITE + L.plate.src"
      alt=""
      aria-hidden="true"
      draggable="false"
      decoding="async"
      class="absolute block select-none"
      @error="hideBrokenAsset"
      :style="{
        left: L.plate.x + 'px',
        top: L.plate.y + 'px',
        width: L.plate.w + 'px',
        height: L.plate.h + 'px',
        maxWidth: 'none',
        opacity: 0,
        pointerEvents: 'none',
      }"
    />

    <svg
      v-if="L && geo"
      aria-hidden="true"
      class="absolute left-0 top-0 block"
      :width="L.W"
      :height="L.H"
      :viewBox="'0 0 ' + L.W + ' ' + L.H"
      :style="{ maxWidth: 'none', overflow: 'hidden' }"
    >
      <defs>
        <radialGradient :id="uid + 'body'" cx="0.36" cy="0.32" r="0.8">
          <stop offset="0" stop-color="#56608f" />
          <stop offset="0.45" stop-color="#2f3555" />
          <stop offset="1" stop-color="#191c30" />
        </radialGradient>
        <radialGradient :id="uid + 'arm'" cx="0.3" cy="0.2" r="1">
          <stop offset="0" stop-color="#4a5382" />
          <stop offset="1" stop-color="#23284a" />
        </radialGradient>
        <radialGradient :id="uid + 'cast'" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#252c3f" stop-opacity="0.55" />
          <stop offset="0.45" stop-color="#252c3f" stop-opacity="0.28" />
          <stop offset="1" stop-color="#252c3f" stop-opacity="0" />
        </radialGradient>
        <radialGradient :id="uid + 'glow'" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#fff4c4" stop-opacity="0.95" />
          <stop offset="1" stop-color="#fff4c4" stop-opacity="0" />
        </radialGradient>
      </defs>

      <g :fill="INK">
        <g
          v-for="(s, i) in geo.streaks"
          :key="'streak-' + i"
          data-part="streak"
          :transform="
            'translate(' +
            (L.cx + Math.cos(s.a) * s.r0).toFixed(1) +
            ' ' +
            (L.cy + Math.sin(s.a) * s.r0).toFixed(1) +
            ') rotate(' +
            ((s.a * 180) / Math.PI).toFixed(2) +
            ')'
          "
        >
          <path
            v-if="!s.trail"
            :ref="reg('st' + i)"
            transform="scale(0.0001 1)"
            :opacity="0.86"
            :d="s.body"
          />
          <path :ref="reg('sb' + i)" transform="scale(0.0001)" :d="s.blob" />
          <circle
            v-for="(d, j) in s.drops"
            :key="'sd-' + i + '-' + j"
            :ref="reg('sd' + i + '_' + j)"
            :r="d.r"
            transform="scale(0.0001)"
          />
        </g>
      </g>

      <g :fill="INK" :style="{ pointerEvents: 'none' }">
        <g
          v-for="(s, i) in geo.speed"
          :key="'speed-' + i"
          :transform="
            'translate(' +
            (L.cx + Math.cos(s.a) * s.r0).toFixed(1) +
            ' ' +
            (L.cy + Math.sin(s.a) * s.r0).toFixed(1) +
            ') rotate(' +
            ((s.a * 180) / Math.PI).toFixed(2) +
            ')'
          "
        >
          <path
            :ref="reg('sl' + i)"
            transform="scale(0.0001 1)"
            :opacity="s.op"
            :d="s.d"
          />
        </g>
      </g>

      <g data-part="sums" :font-family="FONT_FAMILY" font-weight="600" :fill="PEN">
        <g
          v-for="(sm, i) in L.sums"
          :key="'sum-' + i"
          :ref="reg('sg' + i)"
          :transform="'translate(' + sm.x.toFixed(1) + ' ' + sm.y.toFixed(1) + ') rotate(' + sm.rot + ')'"
        >
          <clipPath :id="uid + 'sw' + i">
            <rect
              :ref="reg('sw' + i)"
              :x="sumLayout(sm).x0 - sm.size * 0.2"
              :y="-sm.size * 1.1"
              width="0.01"
              :height="sm.size * 1.7"
            />
          </clipPath>
          <g :clip-path="'url(#' + uid + 'sw' + i + ')'">
            <template v-if="sumLayout(sm).parts.length > 1">
              <text :x="sumLayout(sm).x0" y="0" :font-size="sm.size">
                {{ sumLayout(sm).parts[0] }}
              </text>
              <path
                :d="
                  'M ' +
                  (sumLayout(sm).x0 + sumLayout(sm).a4 + sm.size * 0.04) +
                  ' ' +
                  (-sm.size * 0.3) +
                  ' L ' +
                  (sumLayout(sm).x0 + sumLayout(sm).a4 + sumLayout(sm).dW) +
                  ' ' +
                  (-sm.size * 0.32)
                "
                :stroke="PEN"
                :stroke-width="sm.size * 0.08"
                stroke-linecap="round"
              />
              <circle
                :cx="sumLayout(sm).x0 + sumLayout(sm).a4 + sm.size * 0.04 + sumLayout(sm).dW / 2"
                :cy="-sm.size * 0.56"
                :r="sm.size * 0.055"
              />
              <circle
                :cx="sumLayout(sm).x0 + sumLayout(sm).a4 + sm.size * 0.04 + sumLayout(sm).dW / 2"
                :cy="-sm.size * 0.06"
                :r="sm.size * 0.055"
              />
              <text
                :x="sumLayout(sm).x0 + sumLayout(sm).a4 + sumLayout(sm).dW + sm.size * 0.16"
                y="0"
                :font-size="sm.size"
              >
                {{ sumLayout(sm).parts[1]?.trimStart() }}
              </text>
            </template>
            <text v-else :x="sumLayout(sm).x0" y="0" :font-size="sm.size">
              {{ sm.text }}
            </text>
          </g>
          <path
            v-if="sm.strike"
            :ref="reg('sx' + i)"
            :d="
              'M ' +
              (sumLayout(sm).x0 - sm.size * 0.15) +
              ' ' +
              (-sm.size * 0.28) +
              ' C ' +
              (sumLayout(sm).x0 + sumLayout(sm).wd * 0.3) +
              ' ' +
              (-sm.size * 0.6) +
              ' ' +
              (sumLayout(sm).x0 + sumLayout(sm).wd * 0.2) +
              ' ' +
              (sm.size * 0.05) +
              ' ' +
              (sumLayout(sm).x0 + sumLayout(sm).wd * 0.5) +
              ' ' +
              (-sm.size * 0.3) +
              ' C ' +
              (sumLayout(sm).x0 + sumLayout(sm).wd * 0.75) +
              ' ' +
              (-sm.size * 0.62) +
              ' ' +
              (sumLayout(sm).x0 + sumLayout(sm).wd * 0.72) +
              ' ' +
              (sm.size * 0.05) +
              ' ' +
              (sumLayout(sm).x0 + sumLayout(sm).wd + sm.size * 0.15) +
              ' ' +
              (-sm.size * 0.4)
            "
            fill="none"
            :stroke="RED"
            :stroke-width="sm.size * 0.11"
            stroke-linecap="round"
            pathLength="1"
            stroke-dasharray="1 1.01"
            stroke-dashoffset="1"
          />
        </g>
      </g>

      <g data-part="digits" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <template v-for="(ps, di) in geo.digitPaths" :key="'digit-' + di">
          <g v-for="(d, si) in ps" :key="di + '_' + si">
            <path
              :ref="registerDigitPath('d' + di + '_' + si)"
              data-stroke=""
              :d="d"
              stroke="none"
              pathLength="1"
              stroke-dasharray="1 1.01"
              stroke-dashoffset="1"
            />
            <mask
              :id="uid + 'bm' + di + '_' + si"
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              :width="L.W"
              :height="L.H"
            >
              <path
                :ref="reg('dm' + di + '_' + si)"
                :d="d"
                stroke="#ffffff"
                :stroke-width="geo.bw * 1.6"
                pathLength="1"
                stroke-dasharray="1 1.01"
                stroke-dashoffset="1"
              />
            </mask>
            <g :mask="'url(#' + uid + 'bm' + di + '_' + si + ')'">
              <path
                :d="geo.brush[di]?.[si]"
                fill="#3a3843"
                opacity="0.4"
                :transform="
                  'translate(' + (L.sw * 0.16).toFixed(1) + ' ' + (L.sw * 0.12).toFixed(1) + ')'
                "
              />
              <path :d="geo.brush[di]?.[si]" :fill="INK" />
            </g>
          </g>
        </template>
        <circle
          v-for="(s, i) in geo.speck"
          :key="'speck-' + i"
          :ref="reg('sp' + i)"
          :cx="s.x"
          :cy="s.y"
          r="0"
          :fill="INK"
        />
      </g>

      <circle
        v-for="(_, i) in geo.drops"
        :key="'drop-' + i"
        :ref="reg('dr' + i)"
        :r="L.sw * 0.32"
        :fill="INK"
        opacity="0"
      />

      <g
        :ref="reg('blot')"
        data-part="blot"
        :transform="'translate(' + L.ch.x + ' ' + L.ch.y + ') scale(' + L.ch.s + ')'"
      >
        <ellipse :ref="reg('shadow')" cx="16" cy="4" rx="112" ry="20" :fill="'url(#' + uid + 'cast)'" />
        <ellipse cx="10" cy="1" rx="70" ry="9" fill="#20190f" opacity="0.32" />
        <g :ref="reg('blot-body')">
          <image
            v-for="(fc, i) in FACES"
            :key="'face-' + i"
            :ref="reg('face' + i)"
            :href="SITE + 'face-' + i + '.webp'"
            :x="-fc.fx * FACE_K"
            :y="-fc.bottom * FACE_K"
            :width="fc.w * FACE_K"
            :height="fc.h * FACE_K"
            :opacity="i === 0 ? 1 : 0"
            preserveAspectRatio="none"
            :style="{ maxWidth: 'none' }"
          />
        </g>
        <path
          :ref="reg('sweat1')"
          opacity="0"
          d="M 0 -14 C 6 -5 10 2 10 7 C 10 13 5 17 0 17 C -5 17 -10 13 -10 7 C -10 2 -6 -5 0 -14 Z"
          fill="#cfe0f2"
          :stroke="INK"
          stroke-width="2.4"
        />
        <path
          :ref="reg('sweat0')"
          opacity="0"
          d="M 0 -14 C 6 -5 10 2 10 7 C 10 13 5 17 0 17 C -5 17 -10 13 -10 7 C -10 2 -6 -5 0 -14 Z"
          fill="#cfe0f2"
          :stroke="INK"
          stroke-width="2.4"
        />
        <text
          v-for="i in [0, 1, 2]"
          :key="'q-' + i"
          :ref="reg('q' + i)"
          opacity="0"
          :font-family="FONT_FAMILY"
          font-weight="600"
          font-size="62"
          :fill="INK"
          text-anchor="middle"
          dominant-baseline="central"
        >
          ?
        </text>
        <g :ref="reg('tangleG')" opacity="0">
          <path
            :ref="reg('tangle')"
            d="M -20 4 C -26 -16 -4 -26 10 -16 C 24 -6 14 16 -2 14 C -16 12 -14 -6 -2 -6 C 8 -6 10 6 2 8 C -4 10 -10 0 -2 -2 C 10 -4 26 -10 22 -22 C 18 -32 -4 -30 -18 -20 C -30 -10 -24 14 -6 20 C 8 24 28 16 26 2"
            fill="none"
            :stroke="INK"
            stroke-width="4"
            stroke-linecap="round"
            stroke-linejoin="round"
            pathLength="1"
            stroke-dasharray="1 1.01"
            stroke-dashoffset="1"
          />
        </g>
        <text
          :ref="reg('bang')"
          opacity="0"
          :font-family="FONT_FAMILY"
          font-weight="600"
          font-size="74"
          :fill="RED"
          text-anchor="middle"
          dominant-baseline="central"
        >
          !
        </text>
        <g :ref="reg('bulb')" opacity="0" transform="translate(70 -262) scale(0.0001)">
          <circle r="64" :fill="'url(#' + uid + 'glow)'" />
          <g :stroke="INK" stroke-width="4" stroke-linecap="round" fill="none">
            <path d="M -40 -6 L -54 -10 M -32 -36 L -42 -48 M 0 -50 L 0 -64 M 32 -36 L 42 -48 M 40 -6 L 54 -10" />
          </g>
          <path
            d="M -13 22 C -14 10 -26 4 -26 -12 C -26 -30 -13 -40 0 -40 C 13 -40 26 -30 26 -12 C 26 4 14 10 13 22 Z"
            fill="#fff8dc"
            :stroke="INK"
            stroke-width="4"
            stroke-linejoin="round"
          />
          <path
            d="M -7 18 C -6 6 -10 -6 -4 -10 C 0 -13 3 -6 0 -2 C -3 2 6 -8 7 -12"
            fill="none"
            stroke="#c98b2a"
            stroke-width="2.6"
            stroke-linecap="round"
          />
          <path
            d="M -13 24 L 13 24 M -11 31 L 11 31 M -7 38 L 7 38"
            :stroke="INK"
            stroke-width="4"
            stroke-linecap="round"
          />
          <path
            d="M -16 -24 C -14 -30 -9 -33 -4 -34"
            fill="none"
            stroke="#ffffff"
            stroke-width="4"
            stroke-linecap="round"
          />
        </g>
        <g :ref="reg('puff')" opacity="0">
          <path
            d="M -14 6 C -24 6 -24 -8 -14 -8 C -14 -18 0 -20 4 -12 C 10 -20 24 -14 20 -4 C 28 -2 26 10 16 9 C 12 15 -8 15 -14 6 Z"
            fill="#fbf8f0"
            :stroke="GRAPHITE"
            stroke-width="2.6"
            stroke-linejoin="round"
          />
        </g>
      </g>
    </svg>

    <img
      v-if="L"
      :ref="reg('pencil')"
      data-part="pencil"
      :src="SITE + PENCIL.src"
      alt=""
      aria-hidden="true"
      draggable="false"
      decoding="async"
      class="absolute left-0 top-0 block select-none"
      @error="hideBrokenAsset"
      :style="{
        width: L.pencil.w + 'px',
        height: L.pencil.h + 'px',
        maxWidth: 'none',
        opacity: 0,
        pointerEvents: 'none',
        filter: 'drop-shadow(5px 9px 6px rgba(38,44,64,.38))',
      }"
    />

    <template v-if="L">
      <img
        v-for="(s, i) in L.fly"
        :key="'fly-' + i"
        :ref="reg('fly' + i)"
        data-part="sheet"
        :src="SITE + 'fg-' + s.i + '.webp'"
        alt=""
        aria-hidden="true"
        draggable="false"
        decoding="async"
        class="absolute left-0 top-0 block select-none"
        @error="hideBrokenAsset"
        :style="{
          width: s.w + 'px',
          height: s.h + 'px',
          maxWidth: 'none',
          opacity: 0,
          pointerEvents: 'none',
          filter: 'drop-shadow(6px 12px 10px rgba(38,44,64,.35))',
        }"
      />
    </template>

    <div
      v-if="L"
      :ref="reg('note')"
      dir="rtl"
      data-part="note"
      class="absolute"
      :style="{
        left: L.note.x + 'px',
        top: L.note.y + 'px',
        width: L.note.w + 'px',
        opacity: 0,
        transformOrigin: '50% 0',
        fontFamily: NOTE_FONT_FAMILY,
        color: 'var(--s4-pen)',
      }"
    >
      <div
        class="relative"
        :style="{
          background: 'linear-gradient(175deg, #fffdf6, #f6f0e1)',
          padding:
            (L.note.w * NOTE.pad).toFixed(1) +
            'px ' +
            (L.note.w * NOTE.padX).toFixed(1) +
            'px ' +
            (L.note.w * NOTE.padB).toFixed(1) +
            'px',
          boxShadow:
            '0 1px 0 rgba(255,255,255,.8) inset, 2px 10px 18px -8px rgba(60,44,24,.42), 1px 2px 3px rgba(60,44,24,.18)',
          clipPath:
            'polygon(0 3%, 7% 0, 15% 2.5%, 26% .5%, 38% 2.8%, 51% .4%, 63% 2.4%, 76% .2%, 88% 2.6%, 100% .8%, 100% 100%, 0 100%)',
          backgroundImage:
            'linear-gradient(175deg, #fffdf6, #f6f0e1), repeating-linear-gradient(transparent 0 ' +
            (L.note.w * 0.105).toFixed(1) +
            'px, rgba(120,140,170,.18) ' +
            (L.note.w * 0.105).toFixed(1) +
            'px ' +
            (L.note.w * 0.105 + 1).toFixed(1) +
            'px)',
          backgroundBlendMode: 'multiply',
        }"
      >
        <div
          v-if="props.brandLabel || props.logoSrc"
          :ref="reg('nb')"
          class="flex items-center"
          :style="{
            gap: (L.note.w * 0.032).toFixed(1) + 'px',
            marginBottom: (L.note.w * NOTE.brandGap).toFixed(1) + 'px',
          }"
        >
          <img
            v-if="props.logoSrc"
            :src="props.logoSrc"
            alt=""
            aria-hidden="true"
            draggable="false"
            class="shrink-0 rounded-full object-contain select-none"
            :style="{
              width: (L.note.w * NOTE.logo).toFixed(1) + 'px',
              height: (L.note.w * NOTE.logo).toFixed(1) + 'px',
              filter: 'drop-shadow(0 1px 1px rgba(24,58,45,.16))',
            }"
            @error="hideBrokenAsset"
          />
          <span
            v-if="props.brandLabel"
            :style="{
              fontFamily: NOTE_FANTASY_FONT,
              fontSize: (L.note.w * NOTE.brand).toFixed(1) + 'px',
              lineHeight: NOTE.brandLH,
              fontWeight: 700,
              color: '#183A2D',
            }"
          >
            {{ props.brandLabel }}
          </span>
        </div>
        <h1
          :ref="reg('nt')"
          class="m-0"
          :style="{
            fontSize: L.note.w * NOTE.title + 'px',
            lineHeight: NOTE.titleLH,
            fontWeight: 700,
            color: 'var(--s4-ink)',
            letterSpacing: 0,
          }"
        >
          <span class="sr-only">۴۰۴. </span>
          {{ props.title }}
        </h1>
        <p
          :ref="reg('nm')"
          class="m-0"
          :style="{
            fontSize: L.note.w * NOTE.msg + 'px',
            lineHeight: NOTE.msgLH,
            marginTop: L.note.w * NOTE.gap1 + 'px',
            fontWeight: 600,
            color: 'var(--s4-graphite)',
          }"
        >
          {{ props.message }}
        </p>
        <div :ref="reg('nl')" :style="{ marginTop: L.note.w * NOTE.gap2 + 'px' }">
          <a
            class="s4-link"
            :href="props.homeHref"
            :style="{
              fontSize: L.note.w * NOTE.link + 'px',
              fontWeight: 700,
              color: 'var(--s4-red)',
              lineHeight: NOTE.linkLH,
              paddingBottom: L.note.w * 0.03 + 'px',
            }"
            @click="(e) => emit('home', e)"
            @pointerenter="perkOn(1)"
            @pointerleave="perkOn(0)"
            @focus="onLinkFocus"
            @blur="perkOn(0, false)"
          >
            <span>{{ props.linkLabel }}</span>
            <svg
              class="s4-arrow"
              aria-hidden="true"
              :width="L.note.w * 0.12"
              :height="L.note.w * 0.07"
              viewBox="0 0 40 24"
              :style="{ maxWidth: 'none', overflow: 'visible' }"
            >
              <path
                d="M 2 13 C 12 11 22 12 34 12 M 26 4 C 30 7 33 10 36 12 C 32 15 29 18 25 21"
                fill="none"
                stroke="currentColor"
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <svg
              aria-hidden="true"
              class="absolute left-0"
              :style="{ bottom: 0, width: '100%', height: L.note.w * 0.04 + 'px', maxWidth: 'none', overflow: 'visible' }"
              viewBox="0 0 100 10"
              preserveAspectRatio="none"
            >
              <path
                :ref="reg('nu')"
                class="s4-ul"
                d="M 99 4 C 84 7 68 3 52 5 C 34 8 20 3 1 6"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
                vector-effect="non-scaling-stroke"
                pathLength="1"
                stroke-dasharray="1 1.01"
                stroke-dashoffset="1"
              />
            </svg>
          </a>
        </div>
        <span
          aria-hidden="true"
          class="absolute"
          :style="{
            left: '50%',
            top: -L.note.w * 0.035 + 'px',
            width: L.note.w * 0.3 + 'px',
            height: L.note.w * 0.085 + 'px',
            transform: 'translateX(-50%) rotate(-4deg)',
            background: 'linear-gradient(180deg, rgba(231,219,186,.86), rgba(214,200,162,.86))',
            boxShadow: '0 1px 2px rgba(60,44,24,.18)',
            clipPath: 'polygon(2% 0, 98% 6%, 100% 30%, 97% 60%, 100% 100%, 1% 94%, 3% 62%, 0 32%)',
          }"
        />
      </div>
    </div>
  </div>
</template>

<style>
@font-face {
  font-family: 'S4 Fantasy';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url('/fonts/Marhey-Bold.woff2') format('woff2');
}

@font-face {
  font-family: 'S4 Hand';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url(data:font/woff2;base64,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) format('woff2');
}

.s4-link {
  color: inherit;
  text-decoration: none;
  outline: none;
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  position: relative;
  border-radius: 6px;
  transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1);
}

.s4-link:active {
  transform: scale(0.97);
}

.s4-link:focus-visible {
  box-shadow: 0 0 0 2px var(--s4-paper), 0 0 0 4px var(--s4-red);
}

.s4-link .s4-ul {
  transition: stroke-width 200ms cubic-bezier(0.23, 1, 0.32, 1);
}

.s4-link .s4-arrow {
  transform: scaleX(-1);
  transition: transform 250ms cubic-bezier(0.3, 1.6, 0.5, 1);
}

@media (hover: hover) and (pointer: fine) {
  .s4-link:hover .s4-ul {
    stroke-width: 3.4;
  }

  .s4-link:hover .s4-arrow {
    transform: translateX(-5px) scaleX(-1);
  }
}

.s4-link:focus-visible .s4-ul {
  stroke-width: 3.4;
}

.s4-link:focus-visible .s4-arrow {
  transform: translateX(-5px) scaleX(-1);
}

@media (prefers-reduced-motion: reduce) {
  .s4-link,
  .s4-link .s4-arrow,
  .s4-link .s4-ul {
    transition: none;
  }
}
</style>
