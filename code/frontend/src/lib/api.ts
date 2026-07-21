/**
 * API client with automatic 401 → login redirect (REQ-UI-031).
 */

export type ApiError = {
  /** HTTP status, or 0 when the request never reached the server. */
  status: number
  message: string
  retryAfter?: number
  details?: Array<{ path?: (string | number)[]; message: string }>
}

let onUnauthorized: (() => void) | null = null

export function setOnUnauthorized(handler: () => void) {
  onUnauthorized = handler
}

export async function api<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  // Destructure headers so caller-supplied options can't clobber the merged
  // header object via a later spread (F-FE-044).
  const { headers: customHeaders, ...restOptions } = options

  let res: Response
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...restOptions,
      headers: {
        'Content-Type': 'application/json',
        ...customHeaders,
      },
    })
  } catch {
    // Offline / DNS / server-down: fetch rejects with a bare TypeError that has
    // no status. Surface a typed, user-readable error instead (F-FE-043).
    throw { status: 0, message: 'Network error — please check your connection.' } as ApiError
  }

  if (res.status === 401) {
    // Auth endpoints return 401 for wrong credentials — not a session expiry, so
    // don't trigger the session-expired redirect for them.
    const isAuthEndpoint = path.startsWith('/api/v1/auth/')
    // Only the login endpoint should show the credentials-specific message; other
    // auth endpoints (password change, invite) get a neutral fallback (F-FE-045).
    const isLogin = path.startsWith('/api/v1/auth/login')
    if (!isAuthEndpoint) {
      onUnauthorized?.()
    }

    const fallback401 = isLogin
      ? 'Email or password incorrect.'
      : isAuthEndpoint
        ? 'Authentication failed.'
        : 'Session expired'
    const error: ApiError = { status: 401, message: fallback401 }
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
