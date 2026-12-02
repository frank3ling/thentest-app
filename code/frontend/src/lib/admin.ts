/**
 * Admin API client — REQ-UI-032–043.
 */

import { api } from './api'

export type User = {
  id: string
  email: string
  role: 'admin' | 'user'
  status: 'active' | 'locked'
  isInitialAdmin?: boolean
  createdAt: string
  lastLoginAt: string | null
}

export type SystemToken = {
  id: string
  name: string
  tokenSuffix: string
  createdBy: string
  expiresAt: string | null
  revokedAt?: string | null
  createdAt: string
  lastUsedAt?: string | null
  previousTokenSuffix?: string | null
  previousExpiresAt?: string | null
}

export type InviteResult = {
  id: string
  email: string
  token: string
  expiresAt: string
}

export type TokenCreateResult = {
  id: string
  name: string
  token: string
  expiresAt: string | null
}

export type TokenRotateResult = {
  id: string
  name: string
  token: string
  previousExpiresAt: string
}

export type ResetResult = {
  token: string
  expiresAt: string
  email: string
}

// --- Users ---

export function fetchUsers(): Promise<User[]> {
  return api<User[]>('/api/v1/admin/users')
}

export function createInvite(email: string): Promise<InviteResult> {
  return api<InviteResult>('/api/v1/admin/invites', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function lockUser(id: string): Promise<void> {
  return api('/api/v1/admin/users/' + encodeURIComponent(id) + '/lock', {
    method: 'PATCH',
  })
}

export function unlockUser(id: string): Promise<void> {
  return api('/api/v1/admin/users/' + encodeURIComponent(id) + '/unlock', {
    method: 'PATCH',
  })
}

export function deleteUser(id: string): Promise<void> {
  return api('/api/v1/admin/users/' + encodeURIComponent(id), {
    method: 'DELETE',
  })
}


/** Ends all sessions of a user — "log out everywhere" (REQ-UI-074, F-API-098). */
export function revokeUserSessions(id: string): Promise<void> {
  return api('/api/v1/admin/users/' + encodeURIComponent(id) + '/sessions', {
    method: 'DELETE',
  })
}

export function resetUserPassword(id: string): Promise<ResetResult> {
  return api<ResetResult>('/api/v1/admin/users/' + encodeURIComponent(id) + '/reset', {
    method: 'POST',
  })
}

// --- Tokens ---

export function fetchTokens(): Promise<SystemToken[]> {
  return api<SystemToken[]>('/api/v1/admin/tokens')
}

export function createToken(name: string, expiresIn?: number): Promise<TokenCreateResult> {
  return api<TokenCreateResult>('/api/v1/admin/tokens', {
    method: 'POST',
    body: JSON.stringify({ name, expiresIn: expiresIn || undefined }),
  })
}

export function revokeToken(id: string): Promise<void> {
  return api('/api/v1/admin/tokens/' + encodeURIComponent(id), {
    method: 'DELETE',
  })
}

export function rotateToken(id: string): Promise<TokenRotateResult> {
  return api<TokenRotateResult>('/api/v1/admin/tokens/' + encodeURIComponent(id) + '/rotate', {
    method: 'POST',
  })
}
