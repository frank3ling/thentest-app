/**
 * API client with automatic 401 → login redirect (REQ-UI-031).
 */

type ApiError = {
  status: number
  message: string
  retryAfter?: number
  details?: any[]
}

let onUnauthorized: (() => void) | null = null

export function setOnUnauthorized(handler: () => void) {
  onUnauthorized = handler
}

export async function api<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  })

  if (res.status === 401) {
    // Auth endpoints return 401 for wrong credentials — not a session expiry
    const isAuthEndpoint = path.startsWith('/api/v1/auth/')
    if (!isAuthEndpoint) {
      onUnauthorized?.()
    }

    const error: ApiError = { status: 401, message: isAuthEndpoint ? 'Email or password incorrect.' : 'Session expired' }
    try {
      const body = await res.json()
      if (body.message) error.message = body.message
    } catch {
      // no JSON body
    }
    throw error
  }

  if (!res.ok) {
    const error: ApiError = {
      status: res.status,
      message: 'Request failed',
    }

    try {
      const body = await res.json()
      error.message = body.message || body.error || error.message
      if (body.details) {
        error.details = body.details
      }
    } catch {
      // no JSON body
    }

    if (res.status === 423) {
      const retryAfter = res.headers.get('Retry-After')
      if (retryAfter) {
        error.retryAfter = parseInt(retryAfter, 10)
      }
    }

    throw error
  }

  if (res.status === 204) return undefined as T
  return res.json()
}
