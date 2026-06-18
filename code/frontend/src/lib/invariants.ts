import { api } from './api'
import type { InvariantListResponse, InvariantStatus } from './types'

const PAGE_SIZE = 50

export interface ListFilters {
  severity?: string
  lastResult?: string
  notTestedSinceDays?: number
  labels?: Record<string, string>
}

export async function fetchInvariants(status: InvariantStatus, page = 1, filters: ListFilters = {}, limit = PAGE_SIZE): Promise<InvariantListResponse> {
  const offset = (page - 1) * limit
  const params = new URLSearchParams({
    status,
    limit: String(limit),
    offset: String(offset),
  })
  if (filters.severity) params.set('severity', filters.severity)
  if (filters.lastResult) params.set('lastResult', filters.lastResult)
  if (filters.notTestedSinceDays) params.set('notTestedSinceDays', String(filters.notTestedSinceDays))
  if (filters.labels) {
    for (const [key, value] of Object.entries(filters.labels)) {
      params.set(`labels.${key}`, value)
    }
  }
  return api<InvariantListResponse>(`/api/v1/invariants?${params}`)
}
