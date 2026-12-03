import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import type { InvariantStatus } from '../lib/types'

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import InvariantList from './InvariantList.svelte'
import { formatDate, formatRelativeTime } from '../lib/date'

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000).toISOString()

function inv(overrides: Record<string, unknown> = {}) {
  return {
    id: 'inv-1',
    title: 'Login works',
    statement: 'Users can log in.',
    severity: 'high',
    status: 'active',
    labels: {},
    createdAt: daysAgo(30),
    updatedAt: daysAgo(20),
    lastResult: null,
    ...overrides,
  }
}

function mockList(data: unknown[]) {
  apiMock.mockImplementation(async (path: string) =>
    path.startsWith('/api/v1/invariants/labels')
      ? { facets: {} }
      : { data, meta: { total: data.length, limit: 50, offset: 0, page: 1, totalPages: 1 } },
  )
}

function render_(status: InvariantStatus) {
  return render(InvariantList, { props: { status } })
}

afterEach(() => {
  document.body.innerHTML = ''
  apiMock.mockReset()
})

// invariant-management-ui.md § List Columns: Archived shows an absolute date (format: i18n.md).
test('Archived tab shows the archive date as an absolute date', async () => {
  const updatedAt = daysAgo(20)
  mockList([inv({ status: 'archived', updatedAt })])
  render_('archived')
  const link = await screen.findByRole('link', { name: 'Login works' })
  const row = within(link.closest('tr') as HTMLElement)
  expect(row.getByText(formatDate(updatedAt))).toBeInTheDocument()
})

// Scenario "Last Check with lastSuccessAt".
test('a failed last check names since when it was green', async () => {
  const lastSuccessAt = daysAgo(14)
  mockList([inv({ lastResult: 'failed', lastTestedAt: daysAgo(1), lastSuccessAt })])
  render_('active')
  const hint = await screen.findByText(`(green since: ${formatRelativeTime(lastSuccessAt)})`)
  expect(hint).toHaveClass('muted')
})

test('a passed last check shows no green-since hint', async () => {
  mockList([inv({ lastResult: 'passed', lastTestedAt: daysAgo(1), lastSuccessAt: daysAgo(1) })])
  render_('active')
  await screen.findByRole('link', { name: 'Login works' })
  expect(screen.queryByText(/green since/)).toBeNull()
})

test('requests 50 invariants per page', async () => {
  mockList([])
  render_('active')
  await waitFor(() =>
    expect(apiMock.mock.calls.some(([p]) => /\/api\/v1\/invariants\?status=active&limit=50&/.test(String(p)))).toBe(true),
  )
})

// Filter Bar: the clear button appears only when a filter is active.
test('Reset appears only while a filter is active', async () => {
  mockList([inv()])
  render_('active')
  await screen.findByRole('link', { name: 'Login works' })
  expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull()

  await userEvent.selectOptions(screen.getByLabelText('Filter by severity'), 'high')
  expect(await screen.findByRole('button', { name: 'Reset' })).toBeInTheDocument()
})

// INV-UI-015 (PR-141): the label filter offers only keys and values of the current tab.
test('INV-UI-015: label filter offers only values of invariants on the current tab', async () => {
  const data = [inv({ labels: { spec: 'INV-A' } })]
  apiMock.mockImplementation(async (path: string) => {
    if (path.startsWith('/api/v1/invariants/labels')) {
      // the server answers per status; without one it mixes in archived values
      return path.includes('status=active')
        ? { facets: { spec: ['INV-A'] } }
        : { facets: { spec: ['INV-A', 'INV-B'], old: ['x'] } }
    }
    return { data, meta: { total: data.length, limit: 50, offset: 0, page: 1, totalPages: 1 } }
  })
  render_('active')
  await screen.findByRole('link', { name: 'Login works' })
  await waitFor(() =>
    expect(apiMock.mock.calls.some(([p]) => String(p) === '/api/v1/invariants/labels?status=active')).toBe(true),
  )
  const keySelect = screen.getByLabelText('Filter by label key') as HTMLSelectElement
  expect([...keySelect.options].map((o) => o.value)).not.toContain('old')
  await userEvent.selectOptions(keySelect, 'spec')
  const valueSelect = (await screen.findByLabelText('Filter by label value')) as HTMLSelectElement
  const values = [...valueSelect.options].map((o) => o.value).filter(Boolean)
  expect(values).toEqual(['INV-A'])
})
