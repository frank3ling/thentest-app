import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

const fetchTokens = vi.hoisted(() => vi.fn())
const createToken = vi.hoisted(() => vi.fn())
vi.mock('../lib/admin', () => ({
  fetchTokens,
  createToken,
  revokeToken: vi.fn(),
  rotateToken: vi.fn(),
}))

import SettingsTokens from './SettingsTokens.svelte'

const activeToken = {
  id: 't1',
  name: 'ci-runner',
  createdAt: '2026-12-01T00:00:00.000Z',
  expiresAt: null,
  revokedAt: null,
  tokenSuffix: 'ab12',
  previousExpiresAt: null,
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

// REQ-UI-060: the action is "Revoke" — revoked keys stay in the list, nothing is deleted.
test('REQ-UI-060: active key offers "Revoke", not "Delete"', async () => {
  fetchTokens.mockResolvedValue([activeToken])
  render(SettingsTokens)

  const row = within((await screen.findByText('ci-runner')).closest('tr') as HTMLElement)
  expect(row.getByRole('button', { name: 'Revoke' })).toBeInTheDocument()
  expect(row.queryByRole('button', { name: 'Delete' })).toBeNull()

  await userEvent.click(row.getByRole('button', { name: 'Revoke' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.textContent).toMatch(/Revoke API key "ci-runner"\?/)
  expect(dialog.textContent).not.toMatch(/delete/i)
})

// REQ-UI-059: wording of the create action and the one-time modal.
test('REQ-UI-059: "Create API key" shows the key once with the spec warning', async () => {
  fetchTokens.mockResolvedValue([])
  createToken.mockResolvedValue({ token: 'tt_secret_value', id: 't2' })
  render(SettingsTokens)

  await userEvent.type(screen.getByLabelText('Token name'), 'agent')
  await userEvent.click(screen.getByRole('button', { name: 'Create API key' }))

  const dialog = await screen.findByRole('dialog', { name: 'API key created' })
  expect(dialog.textContent).toContain('This API key is shown only once. Copy it now.')
})
