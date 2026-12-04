import { apiBaseURL } from './config'

export function resolveMediaUrl(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed
  const base = apiBaseURL()
  return `${base}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = dataUrl.match(/^data:([^;,]+)?(;base64)?,(.*)$/)
  if (!match) {
    throw new Error('INVALID_DATA_URL')
  }
  const mime = match[1] || 'application/octet-stream'
  const isBase64 = Boolean(match[2])
  const payload = match[3] ?? ''
  if (!isBase64) {
    return new Blob([decodeURIComponent(payload)], { type: mime })
  }
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Blob([bytes], { type: mime })
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const blob = dataUrlToBlob(dataUrl)
  return new File([blob], filename, { type: blob.type })
}

const MEDIA_PREFIX = '/media/'

export function resolveMediaIn<T>(value: T): T {
  if (typeof value === 'string') {
    return (value.startsWith(MEDIA_PREFIX) ? resolveMediaUrl(value) : value) as unknown as T
  }
  if (Array.isArray(value)) {
    return value.map(item => resolveMediaIn(item)) as unknown as T
  }
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>
    const result: Record<string, unknown> = {}
    for (const key of Object.keys(source)) {
      result[key] = resolveMediaIn(source[key])
    }
    return result as unknown as T
  }
  return value
}
