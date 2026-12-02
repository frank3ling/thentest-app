import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

const fetchUsers = vi.hoisted(() => vi.fn().mockResolvedValue([]))
const revokeUserSessions = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const logout = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('../lib/admin', () => ({
  fetchUsers,
  createInvite: vi.fn(),
  lockUser: vi.fn(),
  unlockUser: vi.fn(),
  deleteUser: vi.fn(),
  resetUserPassword: vi.fn(),
  revokeUserSessions,
}))
vi.mock('../lib/auth.svelte', () => ({
  getCurrentUser: () => ({ id: 'me', email: 'me@test.local', role: 'admin' }),
  logout,
}))

import SettingsUsers from './SettingsUsers.svelte'
import { resetUserPassword } from '../lib/admin'

// REQ-UI-056 (veraltet): Free kennt keinen Rollenwechsel — die Seite darf keinen versprechen.
test('REQ-UI-056: user page intro does not promise role management', () => {
  render(SettingsUsers)

  const heading = screen.getByRole('heading', { name: 'Users', level: 2 })
  const intro = heading.parentElement?.querySelector('.hint')?.textContent ?? ''

  expect(intro).not.toBe('')
  expect(intro.toLowerCase()).not.toMatch(/role|permission/)
})

afterEach(() => {
  document.body.innerHTML = ''
  fetchUsers.mockResolvedValue([])
})

// INV-UI-005 (F-API-180): lock and delete are disabled for the initial admin, with the reason.
test('INV-UI-005: initial admin cannot be locked or deleted, other users can', async () => {
  const user = (id: string, email: string, isInitialAdmin: boolean) => ({
    id,
    email,
    role: 'admin',
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    lastLoginAt: null,
    isInitialAdmin,
  })
  fetchUsers.mockResolvedValue([
    user('u1', 'first@test.local', true),
    user('u2', 'second@test.local', false),
  ])
  render(SettingsUsers)

  const row = async (email: string) =>
    within((await screen.findByText(email)).closest('tr') as HTMLElement)

  const initial = await row('first@test.local')
  // Lock: aria-disabled, still focusable, reason reachable as description (REQ-UI-053).
  const lock = initial.getByRole('button', { name: 'Lock' })
  expect(lock).toHaveAttribute('aria-disabled', 'true')
  expect(lock).not.toBeDisabled()
  expect(lock).toHaveAccessibleDescription('Initial admin cannot be locked')

  // Delete lives in the row menu (REQ-UI-054, REQ-UI-077): disabled, not hidden, reason visible.
  await userEvent.click(initial.getByRole('button', { name: /^More actions for / }))
  const del = within(screen.getByRole('menu')).getByRole('menuitem', { name: /^Delete/ })
  expect(del).toHaveAttribute('aria-disabled', 'true')
  expect(del.textContent).toContain('Initial admin cannot be deleted')
  await userEvent.click(del)
  expect(screen.queryByRole('dialog')).toBeNull()
  await userEvent.keyboard('{Escape}')

  const other = await row('second@test.local')
  expect(other.getByRole('button', { name: 'Lock' })).toBeEnabled()
  expect(other.getByRole('button', { name: 'Lock' })).not.toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(other.getByRole('button', { name: /^More actions for / }))
  const otherDel = within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Delete' })
  expect(otherDel).not.toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(otherDel)
  expect(await screen.findByRole('dialog')).toHaveTextContent('Delete user "second@test.local" permanently?')
})

// INV-UI-005 / REQ-UI-057 (PR-133): Reset PW is disabled for the initial admin like Lock.
test('INV-UI-005: initial admin cannot get a reset link, other users can', async () => {
  const u = (id: string, email: string, isInitialAdmin: boolean) => ({
    id,
    email,
    role: 'admin',
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    lastLoginAt: null,
    isInitialAdmin,
  })
  fetchUsers.mockResolvedValue([u('u1', 'first@test.local', true), u('u2', 'second@test.local', false)])
  vi.mocked(resetUserPassword).mockResolvedValue({
    token: 't',
    expiresAt: '2026-12-01T00:15:00.000Z',
    email: 'second@test.local',
  } as never)
  render(SettingsUsers)

  const row = async (email: string) =>
    within((await screen.findByText(email)).closest('tr') as HTMLElement)

  const reset = (await row('first@test.local')).getByRole('button', { name: 'Reset PW' })
  expect(reset).toHaveAttribute('aria-disabled', 'true')
  expect(reset).not.toBeDisabled()
  expect(reset).toHaveAccessibleDescription('Initial admin cannot be reset')
  await userEvent.click(reset)
  expect(resetUserPassword).not.toHaveBeenCalled()

  const otherReset = (await row('second@test.local')).getByRole('button', { name: 'Reset PW' })
  expect(otherReset).not.toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(otherReset)
  expect(resetUserPassword).toHaveBeenCalledWith('u2')
})

const plainUser = (id: string, email: string) => ({
  id,
  email,
  role: 'admin',
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  lastLoginAt: null,
  isInitialAdmin: false,
})

// REQ-UI-074 (PR-130): "Sign out everywhere" asks first, then ends the user's sessions.
test('REQ-UI-074: sign out everywhere confirms, then revokes the sessions of that user', async () => {
  revokeUserSessions.mockClear()
  logout.mockClear()
  fetchUsers.mockResolvedValue([plainUser('u2', 'other@test.local')])
  render(SettingsUsers)

  const row = within((await screen.findByText('other@test.local')).closest('tr') as HTMLElement)
  await userEvent.click(row.getByRole('button', { name: /^More actions for / }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out everywhere' }))
  expect(revokeUserSessions).not.toHaveBeenCalled()

  const dialog = await screen.findByRole('dialog')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))
  expect(revokeUserSessions).toHaveBeenCalledWith('u2')
  expect(logout).not.toHaveBeenCalled()
})

// REQ-UI-074: on the own account the UI ends on the login screen.
test('REQ-UI-074: sign out everywhere on the own account leads to the login screen', async () => {
  revokeUserSessions.mockClear()
  logout.mockClear()
  fetchUsers.mockResolvedValue([plainUser('me', 'me@test.local')])
  render(SettingsUsers)

  const row = within((await screen.findByText('me@test.local')).closest('tr') as HTMLElement)
  await userEvent.click(row.getByRole('button', { name: /^More actions for / }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out everywhere' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirm' }))
  expect(revokeUserSessions).toHaveBeenCalledWith('me')
  expect(logout).toHaveBeenCalled()
})

// REQ-UI-077 (PR-130): rare actions sit in a row menu, so the row keeps Lock, Delete and "⋯".
test('REQ-UI-077: row shows Lock, Reset PW and a "⋯" menu with Sign out everywhere and Delete', async () => {
  fetchUsers.mockResolvedValue([plainUser('u2', 'other@test.local')])
  render(SettingsUsers)

  const row = within((await screen.findByText('other@test.local')).closest('tr') as HTMLElement)
  expect(row.getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Lock', 'Reset PW', '⋯'])

  const more = row.getByRole('button', { name: 'More actions for other@test.local' })
  expect(more).toHaveAttribute('aria-haspopup', 'menu')
  expect(more).toHaveAttribute('aria-expanded', 'false')

  await userEvent.click(more)
  expect(more).toHaveAttribute('aria-expanded', 'true')
  const menu = screen.getByRole('menu')
  expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent?.trim())).toEqual([
    'Sign out everywhere',
    'Delete',
  ])

  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(more).toHaveFocus()

  await userEvent.click(more)
  await userEvent.click(document.body)
  expect(screen.queryByRole('menu')).toBeNull()
})

// REQ-UI-077: keyboard users land in the menu — it sits after the table in the DOM.
test('REQ-UI-077: opening the row menu focuses its first item, arrows move, Tab closes', async () => {
  fetchUsers.mockResolvedValue([plainUser('u2', 'other@test.local')])
  render(SettingsUsers)

  const row = within((await screen.findByText('other@test.local')).closest('tr') as HTMLElement)
  row.getByRole('button', { name: /^More actions for / }).focus()
  await userEvent.keyboard('{Enter}')
  const items = within(screen.getByRole('menu')).getAllByRole('menuitem')
  expect(items[0]).toHaveFocus()
  await userEvent.keyboard('{ArrowDown}')
  expect(items[1]).toHaveFocus()
  await userEvent.keyboard('{ArrowDown}')
  expect(items[0]).toHaveFocus()
  await userEvent.keyboard('{Tab}')
  expect(screen.queryByRole('menu')).toBeNull()
})

// REQ-UI-077: after a dialog opened from the row menu, focus is back on that row's "⋯" button —
// the menu item that opened it is gone by then (a11y self-test 2026-12-02, REQ-A11Y-009).
test('REQ-UI-077: focus returns to "⋯" after cancelling and after confirming a menu dialog', async () => {
  fetchUsers.mockResolvedValue([plainUser('u2', 'other@test.local')])
  render(SettingsUsers)
  const row = within((await screen.findByText('other@test.local')).closest('tr') as HTMLElement)
  const more = row.getByRole('button', { name: /^More actions for / })

  await userEvent.click(more)
  await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out everywhere' }))
  await screen.findByRole('dialog')
  await userEvent.keyboard('{Escape}')
  await vi.waitFor(() => expect(more).toHaveFocus())

  await userEvent.click(more)
  await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out everywhere' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirm' }))
  await vi.waitFor(() => expect(more).toHaveFocus())
})

// REQ-UI-077: the menu opens upwards when there is no room below (200 % zoom, last row).
test('REQ-UI-077: row menu opens upwards when it would leave the viewport', async () => {
  fetchUsers.mockResolvedValue([plainUser('u2', 'other@test.local')])
  render(SettingsUsers)
  const row = within((await screen.findByText('other@test.local')).closest('tr') as HTMLElement)
  const more = row.getByRole('button', { name: /^More actions for / })
  const height = window.innerHeight
  vi.spyOn(more, 'getBoundingClientRect').mockReturnValue(
    { top: height - 40, bottom: height - 10, left: 300, right: 330, width: 30, height: 30, x: 300, y: height - 40, toJSON: () => ({}) } as DOMRect,
  )
  await userEvent.click(more)
  const menu = screen.getByRole('menu')
  expect(menu.style.bottom).toBe('44px') // innerHeight - (top - 4)
  expect(menu.style.top).toBe('')
})
