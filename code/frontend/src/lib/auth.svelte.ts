/**
 * Auth state — tracks whether the user is authenticated.
 * Uses Svelte 5 runes ($state).
 */

import { api, setOnUnauthorized } from './api'

export type AuthState = 'loading' | 'authenticated' | 'unauthenticated'

export type CurrentUser = {
  id: string
  email: string
  role: 'admin' | 'user'
}

let authState = $state<AuthState>('loading')
let sessionExpiredHint = $state(false)
let currentUser = $state<CurrentUser | null>(null)

export function getAuthState() {
  return authState
}

export function getSessionExpiredHint() {
  return sessionExpiredHint
}

export function getCurrentUser() {
  return currentUser
}

export function clearSessionExpiredHint() {
  sessionExpiredHint = false
}

/** Check if we have a valid session (REQ-UI-024) */
export async function checkSession() {
  try {
    const user = await api<CurrentUser>('/api/v1/auth/me')
    currentUser = user
    authState = 'authenticated'
  } catch {
    currentUser = null
    authState = 'unauthenticated'
  }
}

/** Login with email + password (REQ-UI-025) */
export async function login(email: string, password: string) {
  const user = await api<CurrentUser>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  currentUser = user
  sessionExpiredHint = false
  authState = 'authenticated'
}

/** Logout (REQ-UI-044) */
export async function logout() {
  try {
    await api('/api/v1/auth/logout', { method: 'POST' })
  } catch {
    // even on network error, show login
  }
  currentUser = null
  authState = 'unauthenticated'
}

/** Redeem invite token (REQ-UI-027) */
export async function redeemInvite(token: string, password: string, email?: string) {
  await api(`/api/v1/auth/invite/${token}`, {
    method: 'POST',
    body: JSON.stringify({ password, email }),
  })
}

/** Check invite token validity (Verify token) */
export async function checkInvite(token: string): Promise<{ email: string; isBootstrap: boolean }> {
  return api<{ email: string; isBootstrap: boolean }>(`/api/v1/auth/invite/${token}`)
}

/** Reset password via token (REQ-UI-028) */
export async function resetPassword(token: string, password: string) {
  await api(`/api/v1/auth/reset/${token}`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
}

/** Change password (REQ-UI-029) */
export async function changePassword(currentPassword: string, newPassword: string) {
  await api('/api/v1/auth/password', {
    method: 'PATCH',
    body: JSON.stringify({ currentPassword, newPassword }),
  })
}

// Wire up 401 handler (REQ-UI-031)
setOnUnauthorized(() => {
  // Only show "session expired" if the user was previously authenticated
  if (authState === 'authenticated') {
    sessionExpiredHint = true
  }
  authState = 'unauthenticated'
})
