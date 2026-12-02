import { defineStore } from 'pinia'

export type ReceiptActionTarget = 'cart' | 'orders'

export interface ReceiptAction {
  label: string
  target: ReceiptActionTarget
}

export interface ReceiptPayload {
  title: string
  detail?: string
  figure?: string
  key?: string
  action?: ReceiptAction
}

export interface ReceiptEntry extends ReceiptPayload {
  id: number
  printedAt: string
}

const MAX_RECEIPT_ENTRIES = 4

export const useReceiptStore = defineStore('receipt', {
  state: () => ({
    entries: [] as ReceiptEntry[],
    nextId: 1,
  }),

  getters: {
    hasEntries: (state): boolean => state.entries.length > 0,
  },

  actions: {
    print(payload: ReceiptPayload) {
      if (payload.key && this.entries.some(entry => entry.key === payload.key)) {
        return
      }
      this.entries.push({
        ...payload,
        id: this.nextId,
        printedAt: new Date().toISOString(),
      })
      this.nextId += 1
      if (this.entries.length > MAX_RECEIPT_ENTRIES) {
        this.entries.splice(0, this.entries.length - MAX_RECEIPT_ENTRIES)
      }
    },

    dismiss(id: number) {
      this.entries = this.entries.filter(entry => entry.id !== id)
    },

    tearOff() {
      this.entries = []
    },
  },
})
