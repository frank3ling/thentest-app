import { render, screen, waitFor } from '@testing-library/svelte'
import { expect, test, vi } from 'vitest'

// REQ-COMPL-006 (F-API-179): no filter by person in the protocol list — with "failed" selected it
// would show a failure count per person. The "Performed by" column stays.

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import ProtocolList from './ProtocolList.svelte'
import source from './ProtocolList.svelte?raw'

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
