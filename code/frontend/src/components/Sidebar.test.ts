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

// REQ-UI-047 (PR-130): settings navigation in two labelled groups, links with aria-current,
// no tab roles (the entries change the page, they are not tabs).
test('REQ-UI-047: settings navigation groups Account and Administration', () => {
  render(Sidebar, {
    props: {
      route: 'settings',
      param: 'tokens',
      reviewHasNew: false,
      protocolHasNew: false,
      lastListRoute: 'active',
      navigate: () => {},
    },
  })
  const account = screen.getByRole('list', { name: 'Account' })
  const admin = screen.getByRole('list', { name: 'Administration' })
  expect([...account.querySelectorAll('a')].map((a) => a.textContent?.trim())).toEqual(['Password'])
  expect([...admin.querySelectorAll('a')].map((a) => a.textContent?.trim())).toEqual(['Users', 'API keys'])

  expect(screen.getByRole('link', { name: 'API keys' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('link', { name: 'Users' })).not.toHaveAttribute('aria-current')
  expect(screen.queryAllByRole('tab')).toEqual([])
  expect(screen.queryAllByRole('tablist')).toEqual([])
})
