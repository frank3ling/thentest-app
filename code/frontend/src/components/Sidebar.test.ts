import { render, screen } from '@testing-library/svelte'
import { expect, test, vi } from 'vitest'

// F-FE-084: the "new items" dot must reach screen readers. An aria-label on a role-less span is
// ignored by most of them, so the hint has to be part of the link's accessible name.

vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import Sidebar from './Sidebar.svelte'

test('a tab with new items says so in its accessible name', () => {
  render(Sidebar, {
    props: {
      route: 'dashboard',
      reviewHasNew: true,
      protocolHasNew: false,
      lastListRoute: 'active',
      navigate: () => {},
    },
  })
  const review = screen.getByRole('tab', { name: /Review.*new items/i })
  // Real text, not an aria-label (jsdom counts that label, most screen readers do not).
  expect(review.textContent).toMatch(/new items/i)
  // ARIA prohibits aria-label on elements without a role (span/div).
  const unnamedGeneric = [...document.querySelectorAll('span[aria-label], div[aria-label]')].filter(
    (el) => !el.hasAttribute('role'),
  )
  expect(unnamedGeneric).toEqual([])
  expect(screen.getByRole('tab', { name: 'Protocol' })).toBeTruthy()
})
