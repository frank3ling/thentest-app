/**
 * Document title per route (REQ-A11Y-016, WCAG 2.4.2, F-FE-090).
 * Topic first, product name last, so screen readers and tabs show what the page is about.
 * The topics follow each page's own heading.
 */

const PRODUCT = 'ThenTest'

const routeTopics: Record<string, string> = {
  dashboard: 'Dashboard',
  review: 'Review Invariants',
  active: 'Active Invariants',
  inactive: 'Inactive Invariants',
  archived: 'Archived Invariants',
  protocol: 'Verification Protocol',
  'protocol-filtered': 'Verification Protocol',
  'protocol-detail': 'Verification Run Details',
  create: 'Create Invariant',
  edit: 'Edit Invariant',
  detail: 'Invariant Details',
  playground: 'Playground',
  'not-found': 'Page Not Found',
}

const settingsTopics: Record<string, string> = {
  profile: 'Password',
  users: 'Users',
  tokens: 'API keys',
}

/** Topic of a signed-in page — the accessible name of <main> (REQ-A11Y-019, PR-132). */
export function pageTopic(parsed: { route: string; param?: string }): string {
  if (parsed.route === 'settings') return `${settingsTopics[parsed.param ?? 'profile'] ?? 'Settings'} — Settings`
  return routeTopics[parsed.route] ?? 'Page Not Found'
}

export function pageTitle(parsed: { route: string; param?: string }, authState: string): string {
  let topic: string
  if (parsed.route === 'invite') topic = 'Set your password'
  else if (parsed.route === 'reset') topic = 'Reset password'
  else if (authState !== 'authenticated') topic = 'Sign in'
  else topic = pageTopic(parsed)
  return `${topic} — ${PRODUCT}`
}
