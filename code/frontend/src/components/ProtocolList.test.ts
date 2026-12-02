import { render, screen, waitFor } from '@testing-library/svelte'
import { expect, test, vi } from 'vitest'

// REQ-COMPL-006 (F-API-179): no filter by person in the protocol list — with "failed" selected it
// would show a failure count per person. The "Performed by" column stays.

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import ProtocolList from './ProtocolList.svelte'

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
