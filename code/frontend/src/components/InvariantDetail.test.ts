import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { InvariantStatus } from '../lib/types'

// INV-UI-001 (F-API-180): the action buttons follow the state machine — no button for an invalid
// transition, and no "Edit Specification" for an archived invariant.

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import InvariantDetail from './InvariantDetail.svelte'
import { setFlash } from '../lib/flash'

function invariant(status: InvariantStatus) {
  return {
    id: 'inv-1',
    title: 'Example',
    statement: 'Statement',
    severity: 'medium',
    status,
    referenceUrl: 'https://example.com/spec',
    assertion: 'a',
    failureIndicator: 'f',
    labels: {},
    source: 'human',
    createdAt: '2026-12-01T00:00:00.000Z',
    createdBy: 'u1',
    updatedAt: '2026-12-01T00:00:00.000Z',
    lastResult: null,
  }
}

async function actionsFor(status: InvariantStatus) {
  apiMock.mockImplementation(async (path: string) =>
    path.startsWith('/api/v1/protocol') ? { data: [] } : invariant(status),
  )
  render(InvariantDetail, { props: { id: 'inv-1' } })
  const heading = await screen.findByRole('heading', { name: 'Actions' })
  const card = heading.closest('section') as HTMLElement
  return [...card.querySelectorAll('button')].map((b) => ({
    name: b.textContent?.trim(),
    primary: b.classList.contains('primary'),
  }))
}

afterEach(() => {
  document.body.innerHTML = ''
  apiMock.mockReset()
})

describe('INV-UI-001: detail view actions match the state machine', () => {
  const cases: [InvariantStatus, { name: string; primary: boolean }[]][] = [
    [
      'pending',
      [
        { name: 'Activate', primary: true },
        { name: 'Archive', primary: false },
        { name: 'Edit Specification', primary: false },
      ],
    ],
    [
      'active',
      [
        { name: 'Inactivate', primary: false },
        { name: 'Archive', primary: false },
        { name: 'Edit Specification', primary: false },
      ],
    ],
    [
      'inactive',
      [
        { name: 'Activate', primary: true },
        { name: 'Archive', primary: false },
        { name: 'Edit Specification', primary: false },
      ],
    ],
    ['archived', [{ name: 'Reactivate', primary: true }]],
  ]

  for (const [status, expected] of cases) {
    test(`${status}: ${expected.map((b) => b.name).join(', ')}`, async () => {
      expect(await actionsFor(status)).toEqual(expected)
    })
  }
})

function run(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run-1',
    invariantId: 'inv-1',
    result: 'failed',
    summary: '**Login** button missing',
    testedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    createdBy: 'u1',
    labels: {},
    ...overrides,
  }
}

function mockDetail(status: InvariantStatus, runs: unknown[] = []) {
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') return {}
    return path.startsWith('/api/v1/protocol') ? { data: runs } : invariant(status)
  })
}

describe('REQ-UI-022/023: recent runs section', () => {
  test('each run shows result, relative time and a summary excerpt', async () => {
    mockDetail('active', [run()])
    render(InvariantDetail, { props: { id: 'inv-1' } })
    const link = await screen.findByRole('link', { name: /2 hours ago/ })
    expect(link.getAttribute('href')).toBe('/protocol/run/run-1?fromRun=inv-1')
    expect(link).toHaveTextContent('Login button missing')
    expect(within(link).getByRole('img', { name: 'Status: failed' })).toBeInTheDocument()
  })

  test('ends with "Show all →" to the filtered protocol', async () => {
    mockDetail('active', [run()])
    render(InvariantDetail, { props: { id: 'inv-1' } })
    const link = await screen.findByRole('link', { name: 'Show all →' })
    expect(link.getAttribute('href')).toBe('/protocol/inv-1')
  })
})

// WCAG 2.5.3: the accessible name of the back buttons is their visible text.
test('back button is named by its visible text', async () => {
  mockDetail('active')
  render(InvariantDetail, { props: { id: 'inv-1' } })
  const back = await screen.findByRole('button', { name: '← Back to List' })
  expect(back.hasAttribute('aria-label')).toBe(false)
})

// design-system.md § Aktions-Feedback: inline success message after a status transition.
describe('action feedback', () => {
  const cases: [InvariantStatus, string, string][] = [
    ['pending', 'Activate', 'Invariant activated'],
    ['active', 'Inactivate', 'Invariant deactivated'],
    ['active', 'Archive', 'Invariant archived'],
    ['archived', 'Reactivate', 'Invariant reactivated'],
  ]
  for (const [status, button, message] of cases) {
    test(`${status} → ${button} shows "${message}"`, async () => {
      mockDetail(status)
      render(InvariantDetail, { props: { id: 'inv-1' } })
      await userEvent.click(await screen.findByRole('button', { name: button }))
      expect(await screen.findByRole('status')).toHaveTextContent(message)
    })
  }

  test('shows "Changes saved" left by the editor', async () => {
    setFlash('Changes saved')
    mockDetail('active')
    render(InvariantDetail, { props: { id: 'inv-1' } })
    expect(await screen.findByRole('status')).toHaveTextContent('Changes saved')
  })
})
