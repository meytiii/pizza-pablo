export interface ApiFieldErrors {
  [field: string]: string[]
}

interface EnvelopeError {
  code: string
  message: string
  details: unknown
}

interface ErrorEnvelope {
  success: false
  error: EnvelopeError
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown
  readonly fieldErrors: ApiFieldErrors | null

  constructor(
    status: number,
    code: string,
    message: string,
    details: unknown = null,
    fieldErrors: ApiFieldErrors | null = null
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
    this.fieldErrors = fieldErrors
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError
}

function asEnvelope(value: unknown): ErrorEnvelope | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Record<string, unknown>
  const error = candidate.error
  if (!error || typeof error !== 'object') return null
  const detail = error as Record<string, unknown>
  if (typeof detail.code !== 'string' || typeof detail.message !== 'string') {
    return null
  }
  return {
    success: false,
    error: {
      code: detail.code,
      message: detail.message,
      details: detail.details ?? null,
    },
  }
}

function collectMessages(value: unknown, path: string, result: ApiFieldErrors): boolean {
  if (typeof value === 'string') {
    result[path] = [value]
    return true
  }
  if (Array.isArray(value)) {
    const strings = value.filter((item): item is string => typeof item === 'string')
    if (strings.length > 0) {
      result[path] = strings
    }
    let produced = strings.length > 0
    value.forEach((item, index) => {
      if (typeof item === 'string') return
      if (collectMessages(item, `${path}[${index}]`, result)) produced = true
    })
    return produced
  }
  if (value && typeof value === 'object') {
    let produced = false
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      const nextPath = path ? `${path}.${key}` : key
      if (collectMessages(nested, nextPath, result)) produced = true
    }
    return produced
  }
  return false
}

export function fieldErrorsFrom(details: unknown): ApiFieldErrors | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return null
  }
  const result: ApiFieldErrors = {}
  let produced = false
  for (const [field, value] of Object.entries(details as Record<string, unknown>)) {
    if (collectMessages(value, field, result)) produced = true
  }
  return produced ? result : null
}

export function firstFieldMessage(errors: ApiFieldErrors | null): string | null {
  if (!errors) return null
  for (const messages of Object.values(errors)) {
    const message = messages.find(Boolean)
    if (message) return message
  }
  return null
}

export function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) return error

  const candidate = error as {
    status?: unknown
    statusCode?: unknown
    data?: unknown
    message?: unknown
  }

  const status =
    typeof candidate?.status === 'number'
      ? candidate.status
      : typeof candidate?.statusCode === 'number'
        ? candidate.statusCode
        : 0

  const envelope = asEnvelope(candidate?.data)
  if (envelope) {
    const fieldErrors = fieldErrorsFrom(envelope.error.details)
    const isGenericMessage =
      envelope.error.code === 'VALIDATION_ERROR' ||
      envelope.error.message === 'درخواست نامعتبر است.'
    const message = isGenericMessage
      ? firstFieldMessage(fieldErrors) ?? envelope.error.message
      : envelope.error.message
    return new ApiError(
      status,
      envelope.error.code,
      message,
      envelope.error.details,
      fieldErrors
    )
  }

  if (status >= 400) {
    return new ApiError(
      status,
      'API_ERROR',
      'درخواست نامعتبر است.',
      candidate?.data ?? null,
      fieldErrorsFrom(candidate?.data)
    )
  }

  return new ApiError(
    0,
    'NETWORK_ERROR',
    'اتصال به سرور برقرار نشد. اتصال شبکه را بررسی کنید.',
    null
  )
}
