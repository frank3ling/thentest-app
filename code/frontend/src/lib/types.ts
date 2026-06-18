export type InvariantStatus = 'pending' | 'active' | 'inactive' | 'archived'
export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type TestResult = 'passed' | 'failed' | 'not-testable'

export interface Invariant {
  id: string
  title: string
  statement: string
  status: InvariantStatus
  severity: Severity
  precondition?: string
  assertion: string
  failureIndicator: string
  referenceUrl: string
  verificationHint?: string
  labels?: Record<string, string>
  lastTestedAt?: string
  lastResult?: TestResult
  lastSuccessAt?: string
  createdBy: string
  createdByDisplay?: string
  updatedBy?: string
  createdAt: string
  updatedAt: string
}

export interface PaginationMeta {
  total: number
  limit: number
  offset: number
  page: number
  totalPages: number
}

export interface InvariantListResponse {
  data: Invariant[]
  meta: PaginationMeta
}
