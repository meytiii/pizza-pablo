import type { Directive } from 'vue'

type BoundHandlers = {
  input: () => void
  focus: () => void
  resize: () => void
}

const handlers = new WeakMap<HTMLTextAreaElement, BoundHandlers>()
const minHeights = new WeakMap<HTMLTextAreaElement, number>()

function fit(el: HTMLTextAreaElement) {
  if (!el.isConnected || el.offsetWidth === 0) return

  const measured = el.offsetHeight
  if (!minHeights.has(el) && measured > 0) minHeights.set(el, measured)

  const min = minHeights.get(el) ?? 0
  el.style.height = 'auto'
  const border = el.offsetHeight - el.clientHeight
  el.style.height = `${Math.max(el.scrollHeight + border, min)}px`
}

const autogrow: Directive<HTMLTextAreaElement> = {
  mounted(el) {
    el.style.resize = 'none'
    el.style.overflowY = 'hidden'

    const input = () => fit(el)
    const focus = () => fit(el)
    const resize = () => fit(el)

    handlers.set(el, { input, focus, resize })
    el.addEventListener('input', input)
    el.addEventListener('focus', focus)
    window.addEventListener('resize', resize)
    requestAnimationFrame(resize)
  },
  updated(el) {
    fit(el)
  },
  unmounted(el) {
    const bound = handlers.get(el)
    if (!bound) return
    el.removeEventListener('input', bound.input)
    el.removeEventListener('focus', bound.focus)
    window.removeEventListener('resize', bound.resize)
    handlers.delete(el)
    minHeights.delete(el)
  },
}

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive('autogrow', autogrow)
})
