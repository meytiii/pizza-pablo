import { apiBaseURL } from './config'
import { session } from './session'

export interface StreamOptions {
  onEvent: (payload: unknown) => void
  onError?: (error: Event) => void
}

export function openOrderStream(path: string, options: StreamOptions): () => void {
  if (!import.meta.client) return () => {}

  const url = `${apiBaseURL()}${path}`
  const source = new EventSource(url, { withCredentials: true })

  source.onmessage = event => {
    if (!event.data) return
    try {
      options.onEvent(JSON.parse(event.data))
    } catch {
      options.onEvent(event.data)
    }
  }

  if (options.onError) source.onerror = options.onError

  return () => source.close()
}

export function streamAuthHeader(): string | null {
  const token = session.read().accessToken
  return token ? `Bearer ${token}` : null
}
