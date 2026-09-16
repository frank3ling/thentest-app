import { api } from './api'

export interface LicenseStatus {
  tier: 'free' | 'pro'
  licensee?: string
  expiresAt?: string
  invalidLicensePresent?: boolean
}

export function fetchLicenseStatus(): Promise<LicenseStatus> {
  return api<LicenseStatus>('/api/v1/license')
}
