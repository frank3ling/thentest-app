/**
 * Minimal history-based router (REQ-UI-003/004).
 * Svelte 5 runes for reactive state.
 */

let currentPath = $state(
  window.location.pathname === '/' || window.location.pathname === ''
    ? '/dashboard'
    : window.location.pathname
)

function handlePopState() {
  currentPath =
    window.location.pathname === '/' || window.location.pathname === ''
      ? '/dashboard'
      : window.location.pathname
}

window.addEventListener('popstate', handlePopState)

export function getPath() {
  return currentPath
}

export function navigate(path: string) {
  if (path === currentPath) return
  window.history.pushState(null, '', path)
  currentPath = path
}

export function parseRoute(): { route: string; param?: string } {
  const rawPath = currentPath.split('?')[0]
  const path = rawPath.endsWith('/') && rawPath.length > 1 ? rawPath.slice(0, -1) : rawPath

  // /invite/:token
  const inviteMatch = path.match(/^\/invite\/(.+)$/)
  if (inviteMatch) return { route: 'invite', param: inviteMatch[1] }

  // /reset/:token
  const resetMatch = path.match(/^\/reset\/(.+)$/)
  if (resetMatch) return { route: 'reset', param: resetMatch[1] }

  // /protocol/run/:id
  const runMatch = path.match(/^\/protocol\/run\/(.+)$/)
  if (runMatch) return { route: 'protocol-detail', param: runMatch[1] }

  // /protocol/:invariantId
  const protocolMatch = path.match(/^\/protocol\/(.+)$/)
  if (protocolMatch) return { route: 'protocol-filtered', param: protocolMatch[1] }

  // /inv/:id/edit
  const editMatch = path.match(/^\/inv\/(.+)\/edit$/)
  if (editMatch) return { route: 'edit', param: editMatch[1] }

  // /inv/:id
  const invMatch = path.match(/^\/inv\/(.+)$/)
  if (invMatch) return { route: 'detail', param: invMatch[1] }

  // /settings/:page
  // Unknown settings pages fall through to not-found instead of showing Profile.
  const settingsMatch = path.match(/^\/settings\/(profile|users|tokens)$/)
  if (settingsMatch) return { route: 'settings', param: settingsMatch[1] }

  // /settings → redirect to profile
  if (path === '/settings') return { route: 'settings', param: 'profile' }

  // Simple routes
  const simpleRoutes = ['dashboard', 'review', 'active', 'inactive', 'archived', 'protocol', 'login', 'create', 'playground']
  const simple = path.replace(/^\//, '')
  if (simpleRoutes.includes(simple)) return { route: simple }

  // Default fallback
  return { route: 'not-found' }
}
