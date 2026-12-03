import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

const fetchTokens = vi.hoisted(() => vi.fn())
const createToken = vi.hoisted(() => vi.fn())
const rotateToken = vi.hoisted(() => vi.fn())
vi.mock('../lib/admin', () => ({
  fetchTokens,
  createToken,
  revokeToken: vi.fn(),
  rotateToken,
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
  expect(row.getByRole('button', { name: 'Revoke API key ci-runner' })).toBeInTheDocument()
  expect(row.queryByRole('button', { name: /Delete/ })).toBeNull()

  await userEvent.click(row.getByRole('button', { name: 'Revoke API key ci-runner' }))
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

// REQ-UI-076 (PR-130): after "Create API key" the modal shows how to connect CLI and MCP client,
// with the origin of the running instance and the new value.
test('REQ-UI-076: create modal shows CLI and MCP connection blocks', async () => {
  fetchTokens.mockResolvedValue([])
  createToken.mockResolvedValue({ token: 'tt_secret_value', id: 't2' })
  render(SettingsTokens)

  await userEvent.type(screen.getByLabelText('Token name'), 'agent')
  await userEvent.click(screen.getByRole('button', { name: 'Create API key' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'API key created' }))

  const origin = window.location.origin
  // Scrollable code blocks are named, focusable regions (a11y self-test 2026-12-02).
  const cliRegion = dialog.getByRole('region', { name: 'CLI and agent skill' })
  const mcpRegion = dialog.getByRole('region', { name: 'MCP client (mcp.json)' })
  expect(cliRegion).toHaveAttribute('tabindex', '0')
  expect(mcpRegion).toHaveAttribute('tabindex', '0')
  const cli = cliRegion.textContent ?? ''
  expect(cli).toContain(`THENTEST_URL=${origin}`)
  expect(cli).toContain('THENTEST_TOKEN=tt_secret_value')
  const mcp = mcpRegion.textContent ?? ''
  expect(mcp).toContain(`"url": "${origin}/mcp"`)
  expect(mcp).toContain('"Authorization": "Bearer tt_secret_value"')
  expect(dialog.getAllByRole('button', { name: /^Copy/ }).length).toBeGreaterThanOrEqual(3)
})

// REQ-UI-075 / REQ-UI-076: rotate shows the new value once, without the connection help.
test('REQ-UI-075: rotate shows the new value without connection help', async () => {
  fetchTokens.mockResolvedValue([activeToken])
  rotateToken.mockResolvedValue({ token: 'tt_rotated', previousExpiresAt: '2026-12-03T00:00:00.000Z' })
  render(SettingsTokens)

  const row = within((await screen.findByText('ci-runner')).closest('tr') as HTMLElement)
  await userEvent.click(row.getByRole('button', { name: 'Rotate API key ci-runner' }))
  const dialog = within(await screen.findByRole('dialog'))
  expect((dialog.getByLabelText('Text to copy') as HTMLInputElement).value).toBe('tt_rotated')
  expect(dialog.queryByRole('region', { name: 'CLI and agent skill' })).toBeNull()

  // Closing returns focus to the Rotate button of that row (REQ-A11Y-009).
  await userEvent.keyboard('{Escape}')
  await vi.waitFor(() => expect(row.getByRole('button', { name: 'Rotate API key ci-runner' })).toHaveFocus())
})

// REQ-UI-059 / REQ-A11Y-009 / REQ-A11Y-014: the key field is named "API key", copying is announced,
// a failed copy says so, and closing the dialog returns focus to the name field.
test('REQ-A11Y-014: copying in the create modal is announced, failures too; focus returns on close', async () => {
  fetchTokens.mockResolvedValue([])
  createToken.mockResolvedValue({ token: 'tt_secret_value', id: 't2' })
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'))
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  render(SettingsTokens)

  await userEvent.type(screen.getByLabelText('Token name'), 'agent')
  await userEvent.click(screen.getByRole('button', { name: 'Create API key' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'API key created' }))
  expect((dialog.getByLabelText('API key') as HTMLInputElement).value).toBe('tt_secret_value')

  await userEvent.click(dialog.getByRole('button', { name: 'Copy' }))
  expect(writeText).toHaveBeenCalledWith('tt_secret_value')
  expect(await dialog.findByRole('status')).toHaveTextContent('Copied to clipboard')

  await userEvent.click(dialog.getByRole('button', { name: 'Copy MCP config' }))
  expect(await dialog.findByRole('status')).toHaveTextContent(/Copy failed/)

  await userEvent.keyboard('{Escape}')
  await vi.waitFor(() => expect(screen.getByLabelText('Token name')).toHaveFocus())
})

// WCAG 2.5.3 / REQ-A11Y: row actions name the key they act on; the visible word starts the name.
test('Rotate and Revoke name the API key', async () => {
  fetchTokens.mockResolvedValue([activeToken])
  render(SettingsTokens)
  const row = within((await screen.findByText('ci-runner')).closest('tr') as HTMLElement)
  expect(row.getByRole('button', { name: 'Rotate API key ci-runner' })).toHaveTextContent('Rotate')
  expect(row.getByRole('button', { name: 'Revoke API key ci-runner' })).toHaveTextContent('Revoke')
})
