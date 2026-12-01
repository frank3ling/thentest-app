import { describe, it, expect } from 'vitest'
import { resultIcon } from './format'

// PR-125: one resultIcon instead of five identical copies; the symbols stay the same.
describe('resultIcon', () => {
  it('maps each test result to its symbol', () => {
    expect(resultIcon('passed')).toBe('✓')
    expect(resultIcon('failed')).toBe('✗')
    expect(resultIcon('not-testable')).toBe('△')
  })

  it('falls back to the not-testable symbol for anything else', () => {
    expect(resultIcon('')).toBe('△')
    expect(resultIcon('unknown')).toBe('△')
  })
})
