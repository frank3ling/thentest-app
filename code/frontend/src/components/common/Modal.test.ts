import { render } from '@testing-library/svelte'
import { afterEach, beforeEach, expect, test } from 'vitest'
import Modal from './Modal.svelte'

// REQ-A11Y-009 (F-FE-083): background inert while open; Escape/close returns focus to the trigger.

let app: HTMLDivElement
let trigger: HTMLButtonElement

beforeEach(() => {
  app = document.createElement('div')
  app.id = 'app'
  trigger = document.createElement('button')
  trigger.textContent = 'User menu'
  app.appendChild(trigger)
  document.body.appendChild(app)
})

afterEach(() => {
  document.body.innerHTML = ''
})

test('the app behind an open modal is inert, and no longer after closing', async () => {
  const { rerender } = render(Modal, {
    target: app,
    props: { isOpen: true, title: 'About', onclose: () => {} },
  })
  expect(app.hasAttribute('inert')).toBe(true)

  await rerender({ isOpen: false, title: 'About', onclose: () => {} })
  expect(app.hasAttribute('inert')).toBe(false)
})

test('closing returns focus to returnFocusTo even if focus moved before opening', async () => {
  // The profile menu closes its dropdown before opening the dialog, so the element that had
  // focus at open time is gone — the dialog must return focus to the given trigger.
  const transient = document.createElement('button')
  document.body.appendChild(transient)
  transient.focus()

  const { rerender } = render(Modal, {
    target: app,
    props: { isOpen: true, title: 'About', onclose: () => {}, returnFocusTo: trigger },
  })
  transient.remove()

  await rerender({ isOpen: false, title: 'About', onclose: () => {}, returnFocusTo: trigger })
  expect(document.activeElement).toBe(trigger)
})

test('opening moves focus into the dialog, after the dialog has moved to <body> (F-FE-085)', async () => {
  trigger.focus()
  render(Modal, {
    target: app,
    props: { isOpen: true, title: 'About', onclose: () => {} },
  })
  const dialog = document.querySelector('[role="dialog"]') as HTMLElement
  expect(dialog.parentElement?.parentElement).toBe(document.body)
  expect(dialog.contains(document.activeElement)).toBe(true)
})

// REQ-A11Y-018 (PR-132): when the route changed while the dialog was open, the page change wins —
// the dialog does not pull focus back to its trigger; App.svelte puts it on <main>.
test('REQ-A11Y-018: no focus return to the trigger after a route change', async () => {
  window.history.pushState(null, '', '/settings/users')
  trigger.focus()
  const { rerender } = render(Modal, {
    target: app,
    props: { isOpen: true, title: 'Confirm', onclose: () => {} },
  })
  window.history.pushState(null, '', '/dashboard')

  await rerender({ isOpen: false, title: 'Confirm', onclose: () => {} })
  expect(document.activeElement).not.toBe(trigger)
  window.history.pushState(null, '', '/')
})
