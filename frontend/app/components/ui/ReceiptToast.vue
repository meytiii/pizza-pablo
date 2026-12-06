<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { useReceiptStore } from '~/stores/receipt'
import { useCartStore } from '~/stores/cart'
import { usePersian } from '~/composables/usePersian'
import type { ReceiptAction } from '~/stores/receipt'

const receiptStore = useReceiptStore()
const cartStore = useCartStore()
const { formatTime } = usePersian()

const TEETH = Array.from({ length: 24 }, (_, index) => `${index * 10},8 ${index * 10 + 5},0`).join(' ')

function runAction(action: ReceiptAction) {
  if (action.target === 'cart') {
    cartStore.openCart()
    return
  }
  void navigateTo('/backoffice/orders')
}
</script>

<template>
  <Transition name="t-rise">
    <div
      v-if="receiptStore.hasEntries"
      class="pointer-events-none fixed bottom-4 start-4 z-[110] flex w-72 flex-col items-center md:bottom-6 md:start-6"
      role="status"
      aria-live="polite"
    >
      <div class="pointer-events-none w-64 text-xs text-[var(--color-text-primary)] [filter:drop-shadow(0_10px_22px_rgba(20,20,20,0.16))] [&_button]:pointer-events-auto">
        <svg
          aria-hidden="true"
          viewBox="0 0 240 8"
          preserveAspectRatio="none"
          class="block h-2 w-full fill-white"
        >
          <polygon :points="`0,8 ${TEETH} 240,8`" />
        </svg>

        <ul class="flex flex-col bg-white">
          <TransitionGroup name="t-collapse">
            <li
              v-for="entry in receiptStore.entries"
              :key="entry.id"
              class="collapse-grid"
            >
              <div class="min-h-0 overflow-hidden">
                <div class="relative border-b border-dashed border-[var(--color-border-subtle)] px-4 py-3 pe-11">
                  <p class="text-[11px] text-[var(--color-text-muted)]">{{ formatTime(entry.printedAt) }}</p>
                  <p class="mt-1 flex items-baseline justify-between gap-3 text-sm font-bold">
                    <span class="min-w-0">{{ entry.title }}</span>
                    <span v-if="entry.figure" class="shrink-0 tabular-nums">{{ entry.figure }}</span>
                  </p>
                  <p v-if="entry.detail" class="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
                    {{ entry.detail }}
                  </p>
                  <button
                    v-if="entry.action"
                    type="button"
                    class="mt-1.5 min-h-11 text-[11px] font-bold text-[var(--color-brand-red)] underline decoration-[var(--color-brand-red)]/30 underline-offset-4 transition-colors duration-150 hover:decoration-[var(--color-brand-red)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-border-focus)]"
                    @click="runAction(entry.action)"
                  >
                    {{ entry.action.label }}
                  </button>
                  <button
                    type="button"
                    :aria-label="`بستن اعلان: ${entry.title}`"
                    class="absolute top-1 end-1 grid size-11 place-items-center rounded-sm text-[var(--color-text-muted)] transition-colors duration-150 hover:text-[var(--color-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-border-focus)] active:scale-97"
                    @click="receiptStore.dismiss(entry.id)"
                  >
                    <X :size="13" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          </TransitionGroup>
        </ul>
      </div>

      <div class="pointer-events-none relative z-10 -mt-px flex h-16 w-72 items-end justify-between rounded-2xl bg-[var(--color-brand-black)] px-5 pb-3 text-[11px] text-white/45 shadow-[var(--shadow-lg)] [&_button]:pointer-events-auto">
        <span aria-hidden="true" class="absolute inset-x-3 top-0 h-2 rounded-b-md bg-[var(--color-brand-black-deep)]" />
        <span>صندوق پیتزا پابلو</span>
        <span class="flex items-center gap-2">
          <button
            type="button"
            class="min-h-11 px-1 font-bold text-white/60 underline decoration-white/20 underline-offset-4 transition-colors duration-150 hover:text-white hover:decoration-white/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-97"
            @click="receiptStore.tearOff"
          >
            پاره کردن
          </button>
          <span aria-hidden="true" class="size-1.5 rounded-full bg-[var(--color-success)]" />
        </span>
      </div>
    </div>
  </Transition>
</template>
