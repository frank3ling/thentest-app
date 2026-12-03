import { fireEvent, render, screen } from '@testing-library/svelte'
import { expect, test, vi } from 'vitest'

// INV-UI-002 (F-API-180): the create flow sends no status — the server sets `pending`, whatever
// the editor holds (here: a label that looks like a status).

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import InvariantEditor from './InvariantEditor.svelte'

test('INV-UI-002: create posts the form fields without a status', async () => {
  apiMock.mockResolvedValue({ id: 'new-id' })
  const { container } = render(InvariantEditor)

  const fill = (id: string, value: string) =>
    fireEvent.input(container.querySelector(`#${id}`) as HTMLElement, { target: { value } })
  await fill('f-title', 'Title')
  await fill('f-statement', 'Statement')
  await fill('f-ref', 'https://example.com/spec')
  await fill('f-assertion', 'Assertion')
  await fill('f-failure', 'Failure')
  await fireEvent.click(screen.getByRole('button', { name: '+ Add label' }))
  await fireEvent.input(screen.getByLabelText('Label Key'), { target: { value: 'status' } })
  await fireEvent.input(screen.getByLabelText('Label Value'), { target: { value: 'active' } })

  await fireEvent.submit(container.querySelector('#invariant-form') as HTMLFormElement)

  expect(apiMock).toHaveBeenCalledTimes(1)
  const [path, init] = apiMock.mock.calls[0] as [string, RequestInit]
  expect(path).toBe('/api/v1/invariants')
  expect(init.method).toBe('POST')
  const body = JSON.parse(init.body as string)
  expect(body).not.toHaveProperty('status')
  expect(body).toMatchObject({ title: 'Title', labels: { status: 'active' } })
})

const stored = {
  id: 'inv-1',
  title: 'Title',
  statement: 'Statement',
  severity: 'medium',
  status: 'active',
  referenceUrl: 'https://example.com/spec',
  precondition: 'Logged in',
  assertion: 'Assertion',
  failureIndicator: 'Failure',
  verificationHint: 'Use the CLI',
  labels: { team: 'core' },
}

// Clearing optional fields in the edit form must reach the API: an omitted field would keep the
// stored value (labels replace the stored set as a whole).
test('edit sends cleared precondition, hint and labels', async () => {
  apiMock.mockReset()
  apiMock.mockImplementation(async (_path: string, init?: RequestInit) => (init?.method === 'PATCH' ? {} : stored))
  const { container } = render(InvariantEditor, { props: { id: 'inv-1' } })
  await screen.findByDisplayValue('Logged in')

  await fireEvent.input(container.querySelector('#f-precondition') as HTMLElement, { target: { value: '' } })
  await fireEvent.input(container.querySelector('#f-hint') as HTMLElement, { target: { value: '' } })
  await fireEvent.click(screen.getByRole('button', { name: 'Remove label' }))
  await fireEvent.submit(container.querySelector('#invariant-form') as HTMLFormElement)

  const patch = apiMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH')
  expect(patch).toBeDefined()
  const body = JSON.parse((patch![1] as RequestInit).body as string)
  expect(body).toMatchObject({ precondition: '', verificationHint: '', labels: {} })
})

test('create leaves empty optional fields out', async () => {
  apiMock.mockReset()
  apiMock.mockResolvedValue({ id: 'new-id' })
  const { container } = render(InvariantEditor)
  const fill = (id: string, value: string) =>
    fireEvent.input(container.querySelector(`#${id}`) as HTMLElement, { target: { value } })
  await fill('f-title', 'Title')
  await fill('f-statement', 'Statement')
  await fill('f-ref', 'https://example.com/spec')
  await fill('f-assertion', 'Assertion')
  await fill('f-failure', 'Failure')
  await fireEvent.submit(container.querySelector('#invariant-form') as HTMLFormElement)

  const body = JSON.parse((apiMock.mock.calls[0][1] as RequestInit).body as string)
  expect(body).not.toHaveProperty('precondition')
  expect(body).not.toHaveProperty('verificationHint')
  expect(body).not.toHaveProperty('labels')
})

// design-system.md § Aktions-Feedback: "Changes saved" after an edit, shown on the detail page.
test('a saved edit leaves "Changes saved" for the detail page', async () => {
  apiMock.mockReset()
  apiMock.mockImplementation(async (_path: string, init?: RequestInit) => (init?.method === 'PATCH' ? {} : stored))
  const { container } = render(InvariantEditor, { props: { id: 'inv-1' } })
  await screen.findByDisplayValue('Logged in')
  await fireEvent.submit(container.querySelector('#invariant-form') as HTMLFormElement)
  await vi.waitFor(() => expect(apiMock.mock.calls.some(([, i]) => (i as RequestInit | undefined)?.method === 'PATCH')).toBe(true))

  const { takeFlash } = await import('../lib/flash')
  await vi.waitFor(() => expect(takeFlash()).toBe('Changes saved'))
})
