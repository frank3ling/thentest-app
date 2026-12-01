import { render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { InvariantStatus } from '../lib/types'

// INV-UI-001 (F-API-180): the action buttons follow the state machine — no button for an invalid
// transition, and no "Edit Specification" for an archived invariant.

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import InvariantDetail from './InvariantDetail.svelte'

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
