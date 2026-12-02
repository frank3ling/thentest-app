import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

const changePassword = vi.hoisted(() => vi.fn())
vi.mock('../lib/auth.svelte', () => ({ changePassword }))

afterEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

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

// REQ-A11Y-012 (F-FE-089): each error names its field — it is linked to the input via
// aria-describedby, the input is aria-invalid, and the message sits right under that field.
async function submit(current: string, next: string, confirm: string) {
  render(SettingsProfile)
  await userEvent.type(screen.getByLabelText('Current password'), current)
  await userEvent.type(screen.getByLabelText('New password'), next)
  await userEvent.type(screen.getByLabelText('Confirm new password'), confirm)
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
}

function expectFieldError(label: string, message: string) {
  const input = screen.getByLabelText(label)
  expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(input).toHaveAccessibleDescription(expect.stringContaining(message))
  // Visually directly under the field: the message lives in the same .field block.
  expect(input.closest('.field')?.textContent).toContain(message)
}

test('REQ-A11Y-012: too short new password is reported on the new-password field', async () => {
  await submit('old-password-1', 'short', 'short')
  expectFieldError('New password', 'New password must be at least 10 characters.')
  expect(screen.getByLabelText('Current password')).not.toHaveAttribute('aria-invalid', 'true')
})

test('REQ-A11Y-012: mismatch is reported on the confirm field', async () => {
  await submit('old-password-1', 'new-password-1', 'new-password-2')
  expectFieldError('Confirm new password', 'Passwords do not match.')
})

test('REQ-A11Y-012: wrong current password is reported on the current-password field', async () => {
  changePassword.mockRejectedValue(Object.assign(new Error('Unauthorized'), { status: 401 }))
  await submit('wrong-password', 'new-password-1', 'new-password-1')
  expectFieldError('Current password', 'Current password is incorrect.')
})
