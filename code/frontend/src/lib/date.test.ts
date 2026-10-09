import { expect, test } from 'vitest'
import { formatDate, formatDateTime, formatRelativeTime } from './date'

test('empty and invalid inputs', () => {
  for (const v of [null, undefined, '', 'invalid-date']) {
    expect(formatDate(v)).toBe('—')
    expect(formatDateTime(v)).toBe('—')
    expect(formatRelativeTime(v)).toBe('never')
  }
})

test('absolute dates use ISO 8601 in local time, independent of the locale (i18n.md)', () => {
  // Constructed from local components so the expectation holds in every time zone
  const local = new Date(2026, 5, 8, 9, 5, 0).toISOString()
  expect(formatDate(local)).toBe('2026-06-08')
  expect(formatDateTime(local)).toBe('2026-06-08 09:05')
})

test('relative times are English', () => {
  const now = Date.now()
  const ago = (ms: number) => new Date(now - ms).toISOString()
  expect(formatRelativeTime(ago(15 * 60 * 1000))).toBe('15 minutes ago')
  expect(formatRelativeTime(ago(5 * 60 * 60 * 1000))).toBe('5 hours ago')
  expect(formatRelativeTime(ago(5 * 24 * 60 * 60 * 1000))).toBe('5 days ago')
  expect(formatRelativeTime(ago(26 * 60 * 60 * 1000))).toBe('yesterday')
})
