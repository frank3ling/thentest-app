import { render, screen, within } from '@testing-library/svelte'
import { afterEach, expect, test, vi } from 'vitest'

const fetchUsers = vi.hoisted(() => vi.fn().mockResolvedValue([]))
vi.mock('../lib/admin', () => ({
  fetchUsers,
  createInvite: vi.fn(),
  lockUser: vi.fn(),
  unlockUser: vi.fn(),
  deleteUser: vi.fn(),
  resetUserPassword: vi.fn(),
}))

import SettingsUsers from './SettingsUsers.svelte'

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
  const lock = initial.getByRole('button', { name: 'Lock' })
  const del = initial.getByRole('button', { name: 'Delete' })
  expect(lock).toBeDisabled()
  expect(lock).toHaveAttribute('title', 'Initial admin cannot be locked')
  expect(del).toBeDisabled()
  expect(del).toHaveAttribute('title', 'Initial admin cannot be deleted')

  const other = await row('second@test.local')
  expect(other.getByRole('button', { name: 'Lock' })).toBeEnabled()
  expect(other.getByRole('button', { name: 'Delete' })).toBeEnabled()
})
