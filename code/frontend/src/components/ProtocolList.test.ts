import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

// REQ-COMPL-006 (F-API-179): no filter by person in the protocol list — with "failed" selected it
// would show a failure count per person. The "Performed by" column stays.

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import ProtocolList from './ProtocolList.svelte'
import source from './ProtocolList.svelte?raw'
import chipsSource from './common/LabelChips.svelte?raw'

test('offers no filter by actor and never sends createdBy', async () => {
  apiMock.mockImplementation(async (path: string) =>
    path.startsWith('/api/v1/protocol')
      ? { data: [], meta: { total: 0, limit: 50, offset: 0, page: 1, totalPages: 0 } }
      : { data: [] },
  )
  render(ProtocolList)

  await screen.findByLabelText('Filter by severity')
  await waitFor(() => expect(apiMock).toHaveBeenCalled())
  expect(screen.queryByLabelText('Filter by actor')).toBeNull()
  expect(apiMock.mock.calls.some(([path]) => String(path).includes('createdBy'))).toBe(false)
})

// REQ-A11Y-004 (F-FE-084): with fixed pixel widths on all side columns, the invariant column fell
// to ~12px at 800px viewport (200% zoom) and the title broke after every character. jsdom has no
// layout, so this checks the stylesheet: the text side columns shrink with the table.
test('the text side columns of the table have relative widths', () => {
  for (const col of ['col-result', 'col-actor', 'col-labels']) {
    const rule = source.match(new RegExp(`\\.${col} \\{([^}]*)\\}`))?.[1] ?? ''
    expect(rule, col).toMatch(/width:\s*\d+%/)
  }
})

const navigateMock = vi.hoisted(() => vi.fn())

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run-1',
    invariantId: 'inv-1',
    invariantTitle: 'Login works',
    invariantSeverity: 'high',
    result: 'failed',
    summary: 'Broken',
    testedAt: '2026-12-01T00:00:00.000Z',
    createdBy: 'u1',
    labels: { release: 'v1' },
    ...overrides,
  }
}

function page(data: unknown[]) {
  return { data, meta: { total: data.length, limit: 50, offset: 0, page: 1, totalPages: 1 } }
}

describe('protocol list rows and data', () => {
  beforeEach(async () => {
    const router = await import('../lib/router.svelte')
    vi.mocked(router.navigate).mockImplementation(navigateMock)
  })
  afterEach(() => {
    document.body.innerHTML = ''
    apiMock.mockReset()
    navigateMock.mockReset()
  })

  // F-FE-048 pattern: a real link per row, no role="link" on the <tr>.
  test('each row links to its run with a real anchor, the row itself is no link', async () => {
    apiMock.mockResolvedValue(page([entry()]))
    render(ProtocolList)
    const link = await screen.findByRole('link', { name: /Login works/ })
    expect(link.getAttribute('href')).toBe('/protocol/run/run-1')
    const row = link.closest('tr') as HTMLElement
    expect(row.getAttribute('role')).toBeNull()
    expect(row.getAttribute('tabindex')).toBeNull()
  })

  // REQ-UI-020: a label badge reached by keyboard filters — Enter must not open the run.
  test('Enter on a label badge filters and does not navigate', async () => {
    apiMock.mockResolvedValue(page([entry()]))
    render(ProtocolList)
    const badge = await screen.findByRole('button', { name: 'release:v1' })
    badge.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() =>
      expect(apiMock.mock.calls.some(([p]) => String(p).includes('labels.release=v1'))).toBe(true),
    )
    expect(navigateMock).not.toHaveBeenCalled()
  })

  test('label badges sit above the row overlay', () => {
    const rule = chipsSource.match(/\.label-badge \{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/position:\s*relative/)
    expect(rule).toMatch(/z-index:\s*1/)
  })

  // REQ-UI-018: 50 entries per page.
  test('requests 50 entries per page', async () => {
    apiMock.mockResolvedValue(page([]))
    render(ProtocolList)
    await waitFor(() =>
      expect(apiMock.mock.calls.some(([p]) => /\/api\/v1\/protocol\?limit=50&offset=0/.test(String(p)))).toBe(true),
    )
  })

  // Title and severity come with each entry; no capped invariant list lookup.
  test('uses invariantTitle and invariantSeverity of the entry, no invariant list request', async () => {
    apiMock.mockResolvedValue(page([entry()]))
    render(ProtocolList)
    const table = await screen.findByRole('table', { name: 'Verification Protocol Log' })
    expect(within(table).getByText('Login works')).toBeInTheDocument()
    expect(within(table).getByText('High')).toBeInTheDocument()
    expect(apiMock.mock.calls.some(([p]) => String(p).startsWith('/api/v1/invariants'))).toBe(false)
  })

  test('with an invariant filter the hint names the invariant title', async () => {
    apiMock.mockResolvedValue(page([entry()]))
    render(ProtocolList, { props: { invariantId: 'inv-1' } })
    expect(await screen.findByText(/Showing checks only for invariant/)).toBeInTheDocument()
    expect(screen.getByText('Login works', { selector: 'strong' })).toBeInTheDocument()
  })

  test('a load error shows the error, not the empty state', async () => {
    apiMock.mockRejectedValue(new Error('Server down'))
    render(ProtocolList)
    expect(await screen.findByRole('alert')).toHaveTextContent('Server down')
    expect(screen.queryByText(/No results reported yet|No verification checks found/)).toBeNull()
  })

  test('empty without filters says no results reported yet', async () => {
    apiMock.mockResolvedValue(page([]))
    render(ProtocolList)
    expect(await screen.findByText('No results reported yet.')).toBeInTheDocument()
  })
})
