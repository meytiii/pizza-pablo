export const STORY = {
  tries: 2.1,
  cross: 4.65,
  converge: 6.2,
  reveal: 8.35,
  note: 9.3,
  end: 11.1,
} as const

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a), 0, 1)

export const smooth = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

export const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3)

export const easeOutBack = (t: number) => {
  const x = clamp(t, 0, 1) - 1
  return 1 + 2.70158 * x * x * x + 1.70158 * x * x
}

export const bump = (t: number, a: number, b: number) => Math.sin(Math.PI * seg(t, a, b))

const ADV = [
  24, 21, 24, 56, 45, 60, 56, 12, 33, 33, 36, 45, 20, 33, 20, 33, 45, 45, 45, 45, 45, 44, 46, 45, 45, 44, 20, 20,
  45, 45, 45, 37, 64, 51, 52, 48, 58, 53, 46, 49, 57, 41, 31, 50, 43, 73, 61, 50, 47, 50, 54, 49, 46, 48, 49, 72,
  52, 50, 52, 33, 33, 33, 45, 45, 35, 44, 44, 36, 40, 33, 30, 36, 47, 19, 21, 37, 18, 57, 46, 36, 38, 38, 36, 35,
  33, 37, 33, 52, 34, 34, 32, 33, 33, 33, 45,
]

export function textWidth(s: string, size: number) {
  let w = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c >= 32 && c <= 126) {
      w += ADV[c - 32] ?? 48
    } else if (c >= 0x0600 && c <= 0x06ff) {
      w += c === 0x200c ? 0 : 52
    } else {
      w += 56
    }
  }
  return (w * size) / 100
}

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const FOUR = [
  'M .66 .03 C .52 .21 .28 .46 .05 .67 C .36 .655 .68 .64 .99 .615',
  'M .74 .27 C .73 .5 .72 .76 .735 .99',
]

export const ZERO = [
  'M .53 .04 C .2 .0 .03 .3 .05 .61 C .07 .92 .36 1.0 .6 .975 C .9 .94 1.0 .62 .965 .36 C .93 .12 .74 .01 .5 .045 C .44 .055 .39 .08 .35 .115',
]

export type Box = { x: number; y: number; w: number; h: number }

export function mapPath(d: string, b: Box, deg = 0) {
  const nums = (d.match(/-?\d*\.?\d+/g) || []).map(Number)
  const c = Math.cos((deg * Math.PI) / 180)
  const sn = Math.sin((deg * Math.PI) / 180)
  const out: string[] = []
  for (let i = 0; i < nums.length; i += 2) {
    const x = (nums[i]! - 0.5) * b.w
    const y = (nums[i + 1]! - 0.5) * b.h
    out.push(
      (b.x + b.w / 2 + x * c - y * sn).toFixed(1) +
        ' ' +
        (b.y + b.h / 2 + x * sn + y * c).toFixed(1),
    )
  }
  let k = 0
  return d.replace(/-?\d*\.?\d+\s+-?\d*\.?\d+/g, () => out[k++]!)
}

export const TILT = [-5, 0, 4] as const

export const SITE = 'https://kedhar-components.pages.dev/scribble-storm-404/'

export const PLATES = {
  wide: { src: 'plate-wide.webp', w: 1536, h: 1024, props: [[0, 700, 360, 1024]] },
  tall: { src: 'plate-tall.webp', w: 1024, h: 1536, props: [[0, 1160, 340, 1536]] },
} as const

export const PENCIL = { src: 'pencil-0.webp', w: 1272, h: 760, len: 1437, rot: 49 } as const

export const SPRITES: [number, number][] = [
  [505, 470],
  [468, 468],
  [472, 459],
  [489, 469],
  [505, 475],
  [492, 451],
]

export type Fly = { i: number; x: number; y: number; r: number; w: number; h: number }
export type Sum = { text: string; x: number; y: number; size: number; rot: number; strike: boolean }

export type Layout = {
  W: number
  H: number
  portrait: boolean
  cx: number
  cy: number
  TW: number
  DH: number
  sw: number
  digits: Box[]
  ch: { x: number; y: number; s: number }
  note: { x: number; y: number; w: number; h: number; r: number }
  plate: { src: string; x: number; y: number; w: number; h: number }
  props: Box[]
  pencil: { x: number; y: number; w: number; h: number }
  fly: Fly[]
  sums: Sum[]
}

type Spot = [number, number, number, number, number]

const LAND: Spot[] = [
  [0.02, 0.12, -22, 0.15, 0],
  [0.985, 0.15, 20, 0.15, 1],
  [-0.025, 0.56, -74, 0.135, 3],
  [1.03, 0.6, 76, 0.135, 4],
  [0.62, -0.1, 184, 0.13, 5],
]

const PORT: Spot[] = [
  [-0.04, 0.04, -20, 0.34, 0],
  [1.06, 0.03, 22, 0.34, 1],
  [-0.1, 0.6, -76, 0.32, 3],
  [1.1, 0.6, 76, 0.32, 4],
]

export const NOTE = {
  pad: 0.08,
  padX: 0.09,
  padB: 0.07,
  logo: 0.135,
  brand: 0.095,
  brandLH: 1.35,
  brandGap: 0.04,
  title: 0.095,
  titleLH: 1.35,
  msg: 0.056,
  msgLH: 1.55,
  link: 0.074,
  linkLH: 1.35,
  gap1: 0.025,
  gap2: 0.04,
} as const

export const DEFAULT_404_COPY = {
  brand: 'پیتزا پابلو',
  title: 'صفحه پیدا نشد',
  message: 'دو بار حساب‌وکتاب کردیم؛ این صفحه جور درنمیاد.',
  link: 'منو ببر خونه',
} as const

export function wrapLines(text: string, size: number, width: number) {
  let lines = 1
  let line = 0
  for (const word of text.trim().split(/\s+/)) {
    const w = textWidth(word, size)
    const sp = line > 0 ? textWidth(' ', size) : 0
    if (line > 0 && line + sp + w > width) {
      lines++
      line = w
    } else {
      line += sp + w
    }
  }
  return lines
}

export function noteHeight(w: number, copy: { brand?: string; title: string; message: string; link: string }) {
  const inner = w * (1 - NOTE.padX * 2) - 2
  const brandRow =
    copy.brand === ''
      ? 0
      : Math.max(w * NOTE.logo, w * NOTE.brand * NOTE.brandLH) + w * NOTE.brandGap
  return (
    w * NOTE.pad +
    brandRow +
    wrapLines(copy.title, w * NOTE.title, inner) * w * NOTE.title * NOTE.titleLH +
    w * NOTE.gap1 +
    wrapLines(copy.message, w * NOTE.msg, inner) * w * NOTE.msg * NOTE.msgLH +
    w * NOTE.gap2 +
    wrapLines(copy.link + '   ', w * NOTE.link, inner) * w * NOTE.link * NOTE.linkLH +
    w * 0.03 +
    w * NOTE.padB
  )
}

export function layout(
  W: number,
  H: number,
  copy: { brand?: string; title: string; message: string; link: string } = DEFAULT_404_COPY,
): Layout {
  const portrait = W / H < 0.9
  const cx = W / 2
  let cy: number
  let TW: number
  let DH: number
  let f4: number
  let f0: number
  let gap: number
  if (portrait) {
    cy = H * 0.31
    TW = W * 0.86
    DH = Math.min(H * 0.36, TW * 0.72)
    f4 = 0.27
    f0 = 0.4
    gap = 0.03
  } else {
    cy = H * 0.445
    TW = Math.min(W * 0.68, H * 1.7)
    DH = Math.min(H * 0.47, TW * 0.45)
    f4 = 0.27
    f0 = 0.36
    gap = 0.05
  }
  const w4 = TW * f4
  const w0 = TW * f0
  const top = cy - DH / 2
  const x0 = cx - TW / 2
  const digits: Box[] = [
    { x: x0, y: top, w: w4, h: DH },
    { x: x0 + w4 + TW * gap, y: top, w: w0, h: DH },
    { x: x0 + w4 + TW * gap * 2 + w0, y: top - DH * 0.035, w: w4, h: DH },
  ]
  const sw = DH * 0.068
  const chH = DH * (portrait ? 0.52 : 0.62)
  const ch = { x: cx, y: cy + DH * (portrait ? 0.44 : 0.42), s: chH / 232 }

  const P = portrait ? PLATES.tall : PLATES.wide
  const k = Math.max(W / P.w, H / P.h) * 1.04
  const plate = { src: P.src, w: P.w * k, h: P.h * k, x: (W - P.w * k) / 2, y: (H - P.h * k) / 2 }
  const props: Box[] = P.props.map(([px0, py0, px1, py1]) => ({
    x: plate.x + px0 * k,
    y: plate.y + py0 * k,
    w: (px1 - px0) * k,
    h: (py1 - py0) * k,
  }))

  const plen = portrait ? W * 0.38 : clamp(W * 0.17, 170, 300)
  const pencil = {
    x: portrait ? W * 0.8 : W * 0.905,
    y: portrait ? H * 0.94 : H * 0.905,
    w: (PENCIL.w * plen) / PENCIL.len,
    h: (PENCIL.h * plen) / PENCIL.len,
  }
  const pa = (19 * Math.PI) / 180
  const pbw = plen * Math.cos(pa) + plen * 0.06
  const pbh = plen * Math.sin(pa) + plen * 0.08
  props.push({ x: pencil.x - pbw / 2, y: pencil.y - pbh / 2, w: pbw, h: pbh })

  const fly: Fly[] = (portrait ? PORT : LAND).map(([fx, fy, r, fw, i]) => {
    const w = W * fw
    const sp = SPRITES[i]!
    return { i, x: fx * W, y: fy * H, r, w, h: (w * sp[1]) / sp[0] }
  })

  const fa = DH * (portrait ? 0.11 : 0.135)
  const sums: Sum[] = [
    { text: '2 + 2 = 5 ?', x: cx - TW * (portrait ? 0.25 : 0.3), y: cy - DH * (portrait ? 0.33 : 0.1), size: fa, rot: -7, strike: true },
    { text: '4 ÷ 0 = ?', x: cx, y: cy - DH * (portrait ? 0.17 : 0.36), size: fa * 1.05, rot: 2, strike: false },
    { text: '7 x 8 = 54 ?', x: cx + TW * (portrait ? 0.25 : 0.3), y: portrait ? cy - DH * 0.33 : cy + DH * 0.02, size: fa, rot: 6, strike: true },
  ]

  const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  let note: Layout['note']
  if (portrait) {
    const nw = Math.min(W * 0.8, 300)
    const nh = noteHeight(nw, copy)
    const floor = Math.min(...props.map((p) => p.y)) - H * 0.015
    note = {
      x: cx - nw / 2,
      y: Math.max(cy + DH / 2 + H * 0.004, Math.min(cy + DH / 2 + H * 0.05, floor - nh)),
      w: nw,
      h: nh,
      r: -2,
    }
  } else {
    const nw = clamp(W * 0.215, 248, 336)
    const nh = noteHeight(nw, copy)
    note = {
      x: Math.min(cx + TW * 0.25 - nw / 2, W * 0.86 - nw),
      y: Math.min(cy + DH / 2 + H * 0.025, H - nh - H * 0.025),
      w: nw,
      h: nh,
      r: -3,
    }
    for (const p of props) {
      while (hit({ x: note.x, y: note.y, w: note.w, h: note.h }, p) && note.x > cx) {
        note.x -= 4
      }
    }
  }

  return { W, H, portrait, cx, cy, TW, DH, sw, digits, ch, note, plate, props, pencil, fly, sums }
}

export type Pose = {
  aL: number
  aR: number
  lid: number
  eye: number
  brL: number
  brR: number
  brY: number
  mw: number
  mu: number
  ml: number
  mt: number
  sq: number
  lean: number
  blush: number
}

const P0: Pose = { aL: 18, aR: 18, lid: 0, eye: 1, brL: -10, brR: 10, brY: 0, mw: 7, mu: 1, ml: 3.5, mt: 0, sq: 0, lean: 0, blush: 0.3 }
const pose = (o: Partial<Pose>, from: Pose = P0): Pose => ({ ...from, ...o })
const SCRATCH = pose({ aR: 192, aL: 22, lean: -3, brL: -4, brR: 16, mt: 3, mw: 9, mu: 0.5, ml: 3 })
const OVER = pose({ aL: 183, aR: 183, lid: 0.45, sq: 0.06, brL: -20, brR: 20, mw: 10, mu: -4, ml: -1 })
const WATCH = pose({ aL: 40, aR: 40, eye: 1.12, brL: -6, brR: 6, brY: -5, mw: 6, mu: -5, ml: 5 })
const PUZZLED = pose({ aL: 30, aR: 190, lean: 6, brL: 8, brR: 20, brY: -3, mw: 9, mt: 4, mu: 0, ml: 3 })
const EUREKA = pose({ aL: 150, aR: 150, eye: 1.22, brL: -10, brR: 10, brY: -10, mw: 8, mu: -9, ml: 9, sq: -0.07, blush: 0.5 })
export const FEAR = pose({ aL: 186, aR: 186, eye: 1.2, brL: -22, brR: 22, brY: -12, mw: 5.5, mu: -7, ml: 7, sq: 0.03, blush: 0.15 })
export const PERK = pose({ aL: 140, aR: 58, eye: 1.2, brL: -4, brR: 4, brY: -8, mw: 15, mu: -1, ml: 13, sq: -0.05, blush: 0.7, lean: 5 })

const KEYS: [number, Pose][] = [
  [0, P0],
  [1.55, P0],
  [STORY.tries + 0.05, SCRATCH],
  [STORY.cross - 0.5, SCRATCH],
  [STORY.cross + 0.1, OVER],
  [STORY.converge - 0.5, OVER],
  [STORY.converge + 0.05, WATCH],
  [STORY.reveal - 0.35, WATCH],
  [STORY.reveal + 0.2, PUZZLED],
  [STORY.reveal + 0.38, PUZZLED],
  [STORY.reveal + 0.72, EUREKA],
  [STORY.reveal + 1.15, EUREKA],
  [STORY.reveal + 1.8, FEAR],
]

export function mixPose(a: Pose, b: Pose, k: number): Pose {
  const o = { ...a }
  for (const key of Object.keys(a) as (keyof Pose)[]) {
    o[key] = lerp(a[key], b[key], k)
  }
  return o
}

export function poseAt(t: number): Pose {
  if (t <= KEYS[0]![0]) return KEYS[0]![1]
  for (let i = 1; i < KEYS.length; i++) {
    const [tb, pb] = KEYS[i]!
    if (t <= tb) {
      const [ta, pa] = KEYS[i - 1]!
      return mixPose(pa, pb, smooth((t - ta) / (tb - ta)))
    }
  }
  return KEYS[KEYS.length - 1]![1]
}

export const WARP: [number, number][] = [
  [0, 0],
  [2.1, 1.1],
  [4.65, 2.3],
  [6.2, 2.95],
  [8.35, 3.95],
  [9.3, 4.35],
  [11.1, 5.45],
]

export const REAL_END = WARP[WARP.length - 1]![1]

export function storyTime(real: number) {
  if (real <= 0) return 0
  for (let i = 1; i < WARP.length; i++) {
    const [a0, r0] = WARP[i - 1]!
    const [a1, r1] = WARP[i]!
    if (real <= r1) return a0 + ((real - r0) / (r1 - r0)) * (a1 - a0)
  }
  return STORY.end + (real - REAL_END)
}

export function brushOutline(d: string, maxW: number, seed: number) {
  const n = (d.match(/-?\d*\.?\d+/g) || []).map(Number)
  const raw: [number, number][] = [[n[0]!, n[1]!]]
  for (let i = 2; i + 5 < n.length; i += 6) {
    const p0 = raw[raw.length - 1]!
    for (let k = 1; k <= 40; k++) {
      const t = k / 40
      const u = 1 - t
      raw.push([
        u * u * u * p0[0] + 3 * u * u * t * n[i]! + 3 * u * t * t * n[i + 2]! + t * t * t * n[i + 4]!,
        u * u * u * p0[1] + 3 * u * u * t * n[i + 1]! + 3 * u * t * t * n[i + 3]! + t * t * t * n[i + 5]!,
      ])
    }
  }
  const cum = [0]
  for (let i = 1; i < raw.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(raw[i]![0] - raw[i - 1]![0], raw[i]![1] - raw[i - 1]![1]))
  }
  const total = cum[cum.length - 1] || 1
  const N = 140
  const pts: [number, number][] = []
  let j = 1
  for (let s = 0; s <= N; s++) {
    const target = (s / N) * total
    while (j < cum.length - 1 && cum[j]! < target) j++
    const f = (target - cum[j - 1]!) / (cum[j]! - cum[j - 1]! || 1)
    pts.push([lerp(raw[j - 1]![0], raw[j]![0], f), lerp(raw[j - 1]![1], raw[j]![1], f)])
  }
  const L: string[] = []
  const Rt: string[] = []
  const nib = (-38 * Math.PI) / 180
  let w0 = 0
  for (let s = 0; s <= N; s++) {
    const u = s / N
    const a = pts[Math.max(0, s - 1)]!
    const b = pts[Math.min(N, s + 1)]!
    const tx = b[0] - a[0]
    const ty = b[1] - a[1]
    const tl = Math.hypot(tx, ty) || 1
    const th = Math.atan2(ty, tx)
    let w = 0.62 + 0.38 * smooth(u / 0.08)
    w *= 1 - 0.88 * Math.pow(smooth((u - 0.74) / 0.26), 1.2)
    w *= 1 + 0.09 * Math.sin(u * 11 + seed) + 0.05 * Math.sin(u * 27 + seed * 2)
    w *= 0.74 + 0.34 * Math.abs(Math.sin(th - nib))
    const hw = (maxW * w) / 2
    if (s === 0) w0 = hw
    const nx = -ty / tl
    const ny = tx / tl
    L.push((pts[s]![0] + nx * hw).toFixed(1) + ' ' + (pts[s]![1] + ny * hw).toFixed(1))
    Rt.push((pts[s]![0] - nx * hw).toFixed(1) + ' ' + (pts[s]![1] - ny * hw).toFixed(1))
  }
  Rt.reverse()
  return 'M ' + L.join(' L ') + ' L ' + Rt.join(' L ') + ' A ' + w0.toFixed(1) + ' ' + w0.toFixed(1) + ' 0 0 0 ' + L[0] + ' Z'
}

export function sumWidth(s: { text: string; size: number }) {
  return textWidth(s.text.replace('÷', '+'), s.size)
}

export const FACES = [
  { w: 296, h: 330, fx: 157, bottom: 319 },
  { w: 321, h: 329, fx: 182, bottom: 318 },
  { w: 349, h: 332, fx: 187.5, bottom: 321 },
  { w: 347, h: 332, fx: 187, bottom: 321 },
  { w: 381, h: 331, fx: 200.5, bottom: 320 },
  { w: 333, h: 332, fx: 159.5, bottom: 321 },
  { w: 358, h: 332, fx: 163, bottom: 321 },
] as const

export const FACE_K = 232 / 310

export function facePose(t: number, perk: number, gust: number, live: boolean) {
  if (perk > 0.5) return 6
  if (gust > 0.25) return 4
  if (t < STORY.tries) return 0
  if (t < STORY.cross - 0.2) return 1
  if (t < STORY.converge) return t < STORY.cross + 0.55 ? 3 : 2
  if (t < STORY.reveal) return 0
  if (t < STORY.reveal + 0.6) return 1
  if (t < STORY.reveal + 1.3) return 5
  if (live && t % 2.3 < 0.22) return 3
  return 2
}

export const STROKES: [number, number, number, number][] = [
  [0, 0, 6.35, 6.8],
  [0, 1, 6.76, 7.04],
  [1, 0, 7.0, 7.8],
  [2, 0, 7.72, 8.12],
  [2, 1, 8.08, 8.34],
]

export function blobPath(R: () => number, r: number) {
  const n = 11
  const pts: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const k = i % 4 === 1 ? 1.45 + R() * 0.5 : 0.72 + R() * 0.38
    pts.push([Math.cos(a) * r * k, Math.sin(a) * r * k])
  }
  let d = ''
  for (let i = 0; i < n; i++) {
    const p = pts[i]!
    const q = pts[(i + 1) % n]!
    const mx = (p[0] + q[0]) / 2
    const my = (p[1] + q[1]) / 2
    if (i === 0) d += 'M ' + mx.toFixed(1) + ' ' + my.toFixed(1)
    const r2 = pts[(i + 2) % n]!
    d += ' Q ' + q[0].toFixed(1) + ' ' + q[1].toFixed(1) + ' ' + ((q[0] + r2[0]) / 2).toFixed(1) + ' ' + ((q[1] + r2[1]) / 2).toFixed(1)
  }
  return d + ' Z'
}
