import { fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, expect, test, vi } from 'vitest'

// F-FE-084 / REQ-A11Y-009: the full-size image view behaves like a dialog — focus moves in,
// Escape closes it from anywhere, the page behind is inert, focus returns to the thumbnail.

const apiMock = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ api: apiMock }))
vi.mock('../lib/router.svelte', () => ({ navigate: vi.fn() }))

import ProtocolDetail from './ProtocolDetail.svelte'

afterEach(() => {
  document.body.innerHTML = ''
})

test('the image view takes focus, closes on Escape and returns focus', async () => {
  apiMock.mockImplementation(async (path: string) =>
    path.startsWith('/api/v1/protocol/')
      ? {
          id: 'p1',
          invariantId: 'inv-1',
          result: 'failed',
          summary: 'broken',
          testedAt: '2026-12-01T00:00:00.000Z',
          createdBy: 'u1',
          labels: {},
          attachments: [{ type: 'image', url: 'https://example.com/shot.png', name: 'shot' }],
        }
      : Promise.reject(new Error('not needed')),
  )
  const app = document.createElement('div')
  app.id = 'app'
  document.body.appendChild(app)
  render(ProtocolDetail, { target: app, props: { id: 'p1' } })

  const thumb = await screen.findByRole('button', { name: /Enlarge image/ })
  thumb.focus()
  await fireEvent.click(thumb)

  const dialog = await screen.findByRole('dialog')
  expect(dialog.contains(document.activeElement)).toBe(true)
  expect(app.hasAttribute('inert')).toBe(true)

  await fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(app.hasAttribute('inert')).toBe(false)
  expect(document.activeElement).toBe(thumb)
})

// WCAG 2.5.3: the accessible name of the back button is its visible text.
test('back button is named by its visible text', async () => {
  apiMock.mockImplementation(async (path: string) =>
    path.startsWith('/api/v1/protocol/')
      ? { id: 'p1', invariantId: 'inv-1', result: 'passed', summary: null, testedAt: '2026-12-01T00:00:00.000Z', createdBy: 'u1', labels: {} }
      : Promise.reject(new Error('not needed')),
  )
  render(ProtocolDetail, { props: { id: 'p1' } })
  const back = await screen.findByRole('button', { name: '← Back to List' })
  expect(back.hasAttribute('aria-label')).toBe(false)
})
