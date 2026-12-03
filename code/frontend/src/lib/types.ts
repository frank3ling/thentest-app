export type InvariantStatus = 'pending' | 'active' | 'inactive' | 'archived'
export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type TestResult = 'passed' | 'failed' | 'not-testable'

export interface Invariant {
  id: string
  title: string
  statement: string
  status: InvariantStatus
  severity: Severity
  precondition: string | null
  assertion: string
  failureIndicator: string
  referenceUrl: string
  verificationHint: string | null
  labels: Record<string, string>
  lastTestedAt: string | null
  lastResult: TestResult | null
  lastSuccessAt: string | null
  createdBy: string
  createdByDisplay: string | null
  updatedBy: string | null
  source: string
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

export interface Attachment {
  url: string
  type: 'image' | 'video' | 'log' | 'other'
  name?: string
  sizeBytes?: number
}

export interface ProtocolEntry {
  id: string
  invariantId: string
  invariantTitle?: string
  invariantSeverity?: Severity
  result: TestResult
  summary: string | null
  testedAt: string
  createdBy: string
  createdByDisplay?: string
  labels: Record<string, string>
  attachments?: Attachment[]
}
