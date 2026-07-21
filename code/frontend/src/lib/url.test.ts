import { describe, it, expect } from 'vitest'
import { isSafeUrl } from './url'

describe('isSafeUrl (F-API-099)', () => {
  it('allows http and https URLs', () => {
    expect(isSafeUrl('https://example.com/x')).toBe(true)
    expect(isSafeUrl('http://localhost:3000')).toBe(true)
  })

  it('allows relative and hash navigation targets', () => {
    expect(isSafeUrl('/inv/abc')).toBe(true)
    expect(isSafeUrl('#/settings')).toBe(true)
  })

  it('blocks dangerous schemes regardless of casing and whitespace', () => {
    expect(isSafeUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeUrl('  JavaScript:alert(1)')).toBe(false)
    expect(isSafeUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeUrl('file:///etc/passwd')).toBe(false)
    expect(isSafeUrl('vbscript:msgbox(1)')).toBe(false)
  })

  it('treats empty/nullish input as unsafe', () => {
    expect(isSafeUrl('')).toBe(false)
    expect(isSafeUrl(null)).toBe(false)
    expect(isSafeUrl(undefined)).toBe(false)
  })
})
