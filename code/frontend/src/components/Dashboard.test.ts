import { render, screen } from '@testing-library/svelte'
import { afterEach, expect, test, vi } from 'vitest'

// WCAG 4.1.2: result symbols are hidden from assistive technology; the result is readable text.

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import Dashboard from './Dashboard.svelte'

const failingInv = { id: 'inv-1', title: 'Checkout', severity: 'high', status: 'active', labels: {}, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }
const recentEntry = { id: 'run-2', invariantId: 'inv-2', invariantTitle: 'Search', result: 'not-testable', summary: null, testedAt: '2026-12-01T00:00:00.000Z', createdBy: 'u1', labels: {} }

afterEach(() => {
  document.body.innerHTML = ''
  apiMock.mockReset()
})

test('result symbols are aria-hidden with readable screen-reader text', async () => {
  apiMock.mockImplementation(async (path: string) => {
    if (path.includes('lastResult=failed&limit=10')) return { data: [failingInv], meta: { total: 1 } }
    if (path === '/api/v1/protocol?limit=5') return { data: [recentEntry], meta: { total: 1 } }
    return { data: [], meta: { total: 0 } }
  })
  const { container } = render(Dashboard)

  expect(await screen.findByText('Not testable')).toHaveClass('sr-only')
  expect(screen.getByText('Failed')).toHaveClass('sr-only')
  expect(container.querySelector('span[aria-label]')).toBeNull()
  for (const icon of container.querySelectorAll('.result')) {
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  }
})
