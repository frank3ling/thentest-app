import { render, screen } from '@testing-library/svelte'
import { expect, test, vi } from 'vitest'

vi.mock('../lib/admin', () => ({
  fetchUsers: vi.fn().mockResolvedValue([]),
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
