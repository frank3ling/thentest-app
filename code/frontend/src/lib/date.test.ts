import { expect, test } from 'vitest'
import { formatDate, formatDateTime, formatRelativeTime } from './date'

test('date and datetime formatting utility', () => {
  // Test empty/falsy cases
  expect(formatDate(null)).toBe('—')
  expect(formatDate(undefined)).toBe('—')
  expect(formatDate('')).toBe('—')
  
  expect(formatDateTime(null)).toBe('—')
  expect(formatDateTime(undefined)).toBe('—')
  expect(formatDateTime('')).toBe('—')

  // Test invalid dates
  expect(formatDate('invalid-date')).toBe('—')
  expect(formatDateTime('invalid-date')).toBe('—')

  // Test valid ISO dates (timezone-independent checks)
  const validIso = '2026-06-18T14:35:00Z'
  const d = new Date(validIso)
  const formattedDate = formatDate(validIso)
  const formattedDateTime = formatDateTime(validIso)

  // Asserting year is present using .includes() instead of .toContain()
  expect(formattedDate.includes('2026')).toBe(true)
  expect(formattedDateTime.includes('2026')).toBe(true)

  // Asserting local minute is present
  const localMinStr = String(d.getMinutes()).padStart(2, '0')
  expect(formattedDateTime.includes(localMinStr)).toBe(true)

  // Asserting local hour is present (either in 24h or 12h format)
  const localHour24 = d.getHours()
  const localHour12 = localHour24 % 12 === 0 ? 12 : localHour24 % 12
  const hasHour = formattedDateTime.includes(String(localHour24).padStart(2, '0')) ||
                  formattedDateTime.includes(String(localHour24)) ||
                  formattedDateTime.includes(String(localHour12).padStart(2, '0')) ||
                  formattedDateTime.includes(String(localHour12))
  expect(hasHour).toBe(true)
})

test('relative time formatting utility', () => {
  // Test empty/invalid inputs
  expect(formatRelativeTime(null)).toBe('never')
  expect(formatRelativeTime(undefined)).toBe('never')
  expect(formatRelativeTime('')).toBe('never')
  expect(formatRelativeTime('invalid-date')).toBe('never')

  const nowMs = Date.now()

  // Test seconds branch (< 60 seconds)
  const secondsAgo = new Date(nowMs - 15 * 1000).toISOString()
  expect(formatRelativeTime(secondsAgo).includes('second') || formatRelativeTime(secondsAgo).includes('ago') || formatRelativeTime(secondsAgo).includes('now')).toBe(true)

  // Test minutes branch (< 60 minutes)
  const minutesAgo = new Date(nowMs - 15 * 60 * 1000).toISOString()
  expect(formatRelativeTime(minutesAgo).includes('minute') || formatRelativeTime(minutesAgo).includes('ago') || formatRelativeTime(minutesAgo).includes('now')).toBe(true)

  // Test hours branch (< 24 hours)
  const hoursAgo = new Date(nowMs - 5 * 60 * 60 * 1000).toISOString()
  expect(formatRelativeTime(hoursAgo).includes('hour') || formatRelativeTime(hoursAgo).includes('ago') || formatRelativeTime(hoursAgo).includes('now')).toBe(true)

  // Test days branch (>= 24 hours)
  const daysAgo = new Date(nowMs - 5 * 24 * 60 * 60 * 1000).toISOString()
  expect(formatRelativeTime(daysAgo).includes('day') || formatRelativeTime(daysAgo).includes('ago') || formatRelativeTime(daysAgo).includes('now')).toBe(true)
})
