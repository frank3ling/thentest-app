import { render, screen } from '@testing-library/svelte'
import { afterEach, expect, test, vi } from 'vitest'
import ConfirmModal from './ConfirmModal.svelte'

afterEach(() => {
  document.body.innerHTML = ''
})

// design-system.md § Button (F-FE-093): the confirm action of a destructive dialog (Delete, Revoke,
// Sign out everywhere) is the outlined Danger button — styled by the shared Button component,
// not by a bare `class="danger"` that no stylesheet defines.
test('F-FE-093: confirm button uses the Danger variant of the shared Button', () => {
  render(ConfirmModal, {
    isOpen: true,
    title: 'Revoke API key?',
    message: 'Revoke API key "ci-runner"?',
    confirmText: 'Revoke',
    onconfirm: vi.fn(),
    oncancel: vi.fn(),
  })
  const confirm = screen.getByRole('button', { name: 'Revoke' })
  expect(confirm).toHaveClass('btn', 'danger')
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveClass('btn', 'secondary')
})

// The loading state keeps the button's name (spinner is decorative) and blocks a double submit.
test('F-FE-093: loading confirm button is disabled', () => {
  render(ConfirmModal, {
    isOpen: true,
    title: 'Delete user?',
    message: 'Delete user permanently?',
    confirmText: 'Delete',
    loading: true,
    onconfirm: vi.fn(),
    oncancel: vi.fn(),
  })
  expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
})
