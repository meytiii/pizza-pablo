import { apiBaseURL, apiRuntimeConfig } from './config'

export const ORDER_STREAM_EVENTS = [
  'order.created_or_paid',
  'order.status_changed',
  'order.prep_time_updated',
  'order.cancellation_requested',
  'order.cancellation_rejected',
  'notification.created',
] as const

export interface StreamOptions {
  onEvent: (payload: unknown) => void
  onOpen?: () => void
  onError?: (error: Event) => void
  events?: readonly string[]
  query?: Record<string, string>
}

export function openOrderStream(path: string, options: StreamOptions): () => void {
  if (!import.meta.client) return () => {}

  if (import.meta.dev && apiRuntimeConfig().mockApi) {
    let closed = false
    let cleanup: (() => void) | null = null
    void import('./mock/stream').then(({ openMockOrderStream }) => {
      if (!closed) {
        cleanup = openMockOrderStream(path, options)
      }
    })
    return () => {
      closed = true
      cleanup?.()
    }
  }

  const params = new URLSearchParams(options.query ?? {})
  const search = params.toString()
  const url = `${apiBaseURL()}${path}${search ? `?${search}` : ''}`
  const source = new EventSource(url, { withCredentials: true })
  const names = options.events ?? ORDER_STREAM_EVENTS

  const handle = (event: MessageEvent) => {
    if (!event.data) return
    try {
      options.onEvent(JSON.parse(event.data))
    } catch {
      options.onEvent(event.data)
    }
  }

  for (const name of names) source.addEventListener(name, handle as EventListener)

  source.onmessage = handle
  if (options.onOpen) source.onopen = options.onOpen
  if (options.onError) source.onerror = options.onError

  return () => source.close()
}
