import { ORDER_STREAM_EVENTS, type StreamOptions } from '~/api/stream'
import type { OrderStreamEvent } from '~/types'

type StreamListener = (event: OrderStreamEvent) => void

const listeners = new Set<StreamListener>()
let channel: BroadcastChannel | null = null

function ensureChannel(): BroadcastChannel | null {
  if (!import.meta.client || typeof BroadcastChannel === 'undefined') return null
  if (!channel) {
    channel = new BroadcastChannel('pizza_pablo_mock_stream_v1')
    channel.onmessage = (msg: MessageEvent<OrderStreamEvent>) => {
      if (!msg.data) return
      for (const listener of listeners) {
        listener(msg.data)
      }
    }
  }
  return channel
}

export function emitMockOrderEvent(event: OrderStreamEvent): void {
  for (const listener of listeners) {
    listener(event)
  }
  ensureChannel()?.postMessage(event)
}

export function openMockOrderStream(path: string, options: StreamOptions): () => void {
  ensureChannel()
  const allowedEvents = new Set(options.events ?? ORDER_STREAM_EVENTS)
  const orderIdMatch = path.match(/\/orders\/(\d+)\//)
  const targetOrderId = orderIdMatch ? Number(orderIdMatch[1]) : null

  const listener: StreamListener = (payload) => {
    if (targetOrderId !== null && payload.order_id !== targetOrderId) return
    if (!allowedEvents.has(payload.event_type)) return
    options.onEvent(payload)
  }

  listeners.add(listener)
  if (options.onOpen) {
    setTimeout(() => {
      options.onOpen?.()
    }, 10)
  }

  return () => {
    listeners.delete(listener)
  }
}
