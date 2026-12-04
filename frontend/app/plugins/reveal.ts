import type { Directive, DirectiveBinding } from 'vue'

interface RevealOptions {
  delay?: number
  stagger?: number
  distance?: number
}

type RevealElement = HTMLElement & {
  __revealObserver?: IntersectionObserver
}

const HIDDEN_ATTR = 'data-reveal'
const SHOWN_ATTR = 'data-revealed'
const DEFAULT_DISTANCE = 18
const STAGGER_STEP = 60

let hydrated = false

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function resolveOptions(
  binding: DirectiveBinding<RevealOptions | undefined>
): Required<RevealOptions> {
  const value = binding.value ?? {}
  return {
    delay: value.delay ?? 0,
    stagger: value.stagger ?? (binding.modifiers.stagger ? STAGGER_STEP : 0),
    distance: value.distance ?? DEFAULT_DISTANCE,
  }
}

function collectTargets(el: HTMLElement, stagger: number): HTMLElement[] {
  if (stagger <= 0) return [el]
  return Array.from(el.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement
  )
}

function show(targets: HTMLElement[]) {
  for (const target of targets) {
    target.setAttribute(SHOWN_ATTR, '')
    target.removeAttribute(HIDDEN_ATTR)
  }
}

function hide(targets: HTMLElement[], delay: number, stagger: number, distance: number) {
  targets.forEach((target, index) => {
    target.setAttribute(HIDDEN_ATTR, '')
    target.style.setProperty('--reveal-distance', `${distance}px`)
    if (delay > 0 || stagger > 0) {
      target.style.setProperty('--reveal-delay', `${delay + index * stagger}ms`)
    }
  })
}

const reveal: Directive<RevealElement, RevealOptions | undefined> = {
  getSSRProps() {
    return {}
  },

  mounted(el, binding) {
    if (typeof window === 'undefined') return

    const { delay, stagger, distance } = resolveOptions(binding)
    const targets = collectTargets(el, stagger)
    if (targets.length === 0) return

    if (!('IntersectionObserver' in window) || prefersReducedMotion()) {
      show(targets)
      return
    }

    if (!hydrated && el.getBoundingClientRect().top < window.innerHeight) {
      show(targets)
      return
    }

    hide(targets, delay, stagger, distance)

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          observer.disconnect()
          delete el.__revealObserver
          requestAnimationFrame(() => requestAnimationFrame(() => show(targets)))
          break
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.01 }
    )

    observer.observe(el)
    el.__revealObserver = observer
  },

  unmounted(el) {
    el.__revealObserver?.disconnect()
    delete el.__revealObserver
  },
}

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive('reveal', reveal)

  nuxtApp.hook('app:mounted', () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        hydrated = true
      })
    })
  })
})
