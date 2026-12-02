import { expect, test } from 'vitest'
import { pageTitle, pageTopic } from './page-title'

// REQ-A11Y-016 (F-FE-090): every page has a <title> that names its topic; the product name
// comes last so the topic is read first.
test('REQ-A11Y-016: each signed-in route has its own descriptive title', () => {
  const cases: [{ route: string; param?: string }, string][] = [
    [{ route: 'dashboard' }, 'Dashboard — ThenTest'],
    [{ route: 'review' }, 'Review Invariants — ThenTest'],
    [{ route: 'active' }, 'Active Invariants — ThenTest'],
    [{ route: 'inactive' }, 'Inactive Invariants — ThenTest'],
    [{ route: 'archived' }, 'Archived Invariants — ThenTest'],
    [{ route: 'protocol' }, 'Verification Protocol — ThenTest'],
    [{ route: 'protocol-filtered', param: 'x' }, 'Verification Protocol — ThenTest'],
    [{ route: 'protocol-detail', param: 'x' }, 'Verification Run Details — ThenTest'],
    [{ route: 'create' }, 'Create Invariant — ThenTest'],
    [{ route: 'edit', param: 'x' }, 'Edit Invariant — ThenTest'],
    [{ route: 'detail', param: 'x' }, 'Invariant Details — ThenTest'],
    [{ route: 'settings', param: 'profile' }, 'Password — Settings — ThenTest'],
    [{ route: 'settings', param: 'users' }, 'Users — Settings — ThenTest'],
    [{ route: 'settings', param: 'tokens' }, 'API keys — Settings — ThenTest'],
    [{ route: 'playground' }, 'Playground — ThenTest'],
    [{ route: 'not-found' }, 'Page Not Found — ThenTest'],
  ]
  for (const [parsed, title] of cases) {
    expect(pageTitle(parsed, 'authenticated'), parsed.route).toBe(title)
  }
})

test('REQ-A11Y-016: public pages have their own titles', () => {
  expect(pageTitle({ route: 'dashboard' }, 'unauthenticated')).toBe('Sign in — ThenTest')
  expect(pageTitle({ route: 'invite', param: 't' }, 'unauthenticated')).toBe('Set your password — ThenTest')
  expect(pageTitle({ route: 'reset', param: 't' }, 'unauthenticated')).toBe('Reset password — ThenTest')
})

test('REQ-A11Y-016: no two signed-in routes share a title', () => {
  const routes = ['dashboard', 'review', 'active', 'inactive', 'archived', 'protocol', 'create', 'playground', 'not-found']
  const titles = routes.map((route) => pageTitle({ route }, 'authenticated'))
  expect(new Set(titles).size).toBe(titles.length)
})

// REQ-A11Y-019 (PR-132): <main> is named after the page topic — the title without the product name.
test('REQ-A11Y-019: pageTopic is the title without " — ThenTest"', () => {
  expect(pageTopic({ route: 'dashboard' })).toBe('Dashboard')
  expect(pageTopic({ route: 'settings', param: 'users' })).toBe('Users — Settings')
  expect(pageTopic({ route: 'detail', param: 'x' })).toBe('Invariant Details')
  for (const route of ['dashboard', 'review', 'protocol', 'create', 'not-found']) {
    expect(pageTitle({ route }, 'authenticated')).toBe(`${pageTopic({ route })} — ThenTest`)
  }
})
