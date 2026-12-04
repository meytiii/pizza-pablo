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

export function fieldErrorsFrom(details: unknown): ApiFieldErrors | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return null
  }
  const entries = Object.entries(details as Record<string, unknown>)
  if (entries.length === 0) return null
  const result: ApiFieldErrors = {}
  for (const [field, value] of entries) {
    if (Array.isArray(value) && value.every(item => typeof item === 'string')) {
      result[field] = value as string[]
    } else if (typeof value === 'string') {
      result[field] = [value]
    } else {
      return null
    }
  }
  return result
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
    return new ApiError(
      status,
      envelope.error.code,
      envelope.error.message,
      envelope.error.details,
      fieldErrorsFrom(envelope.error.details)
    )
  }

  if (status >= 400) {
    return new ApiError(
      status,
      'API_ERROR',
      'درخواست نامعتبر است.',
      candidate?.data ?? null
    )
  }

  return new ApiError(
    0,
    'NETWORK_ERROR',
    'اتصال به سرور برقرار نشد. اتصال شبکه را بررسی کنید.',
    null
  )
}
