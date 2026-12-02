import { render, screen } from '@testing-library/svelte'
import { expect, test, vi } from 'vitest'

vi.mock('../lib/auth.svelte', () => ({ changePassword: vi.fn() }))

import SettingsProfile from './SettingsProfile.svelte'

// REQ-UI-049 / settings-ui.md § Nicht in Scope: changing the email is not offered,
// so the page must not announce it.
test('REQ-UI-049: page intro does not promise email changes', () => {
  render(SettingsProfile)
  const intro = document.querySelector('.header-info .hint')?.textContent ?? ''
  expect(intro).not.toBe('')
  expect(intro.toLowerCase()).not.toContain('email')
  expect(screen.getByRole('button', { name: 'Change password' })).toBeInTheDocument()
})
