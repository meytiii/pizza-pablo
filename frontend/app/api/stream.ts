import { apiBaseURL } from './config'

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
  onError?: (error: Event) => void
  events?: readonly string[]
}

export function openOrderStream(path: string, options: StreamOptions): () => void {
  if (!import.meta.client) return () => {}

  const url = `${apiBaseURL()}${path}`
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
  if (options.onError) source.onerror = options.onError

  return () => source.close()
}
