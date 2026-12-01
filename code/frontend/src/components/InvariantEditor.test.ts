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
