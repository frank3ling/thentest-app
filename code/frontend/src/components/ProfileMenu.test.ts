import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { version } from '../../package.json'

vi.mock('../lib/auth.svelte', () => ({
  getCurrentUser: () => ({ id: 'u1', email: 'ada.lovelace@test.local', role: 'admin' }),
  logout: vi.fn(),
}))
const navigate = vi.hoisted(() => vi.fn())
vi.mock('../lib/router.svelte', () => ({ navigate }))

import ProfileMenu from './ProfileMenu.svelte'

// REQ-UI-044 (PR-130): the menu offers exactly Settings and Sign out, plus a footer;
// licensing.md "UI About & Support Options": version, license and one repo link, no About modal.
test('REQ-UI-044: profile menu has Settings, Sign out and a footer, no GitHub/About entries', async () => {
  render(ProfileMenu)
  await userEvent.click(screen.getByRole('button', { name: /User menu$/ }))

  const menu = document.querySelector('.dropdown') as HTMLElement
  const items = within(menu.querySelector('.menu-items') as HTMLElement)
  const labels = [...menu.querySelectorAll('.menu-items > a, .menu-items > button')]
    .map((el) => el.textContent?.trim())
    .filter((l) => l !== 'OpenAPI Spec') // dev-only entry, no spec promise
  expect(labels).toEqual(['Settings', 'Sign out'])
  expect(items.queryByText('About')).toBeNull()
  expect(items.queryByText('GitHub')).toBeNull()

  // A <footer> inside the dropdown would be a second contentinfo landmark (a11y self-test).
  expect(menu.querySelector('footer')).toBeNull()
  const footer = menu.querySelector('.menu-footer') as HTMLElement
  expect(footer).not.toBeNull()
  expect(footer.textContent).toContain('ThenTest')
  expect(footer.textContent).toContain(`v${version}`)
  expect(footer.textContent).toContain('FSL-1.1-Apache-2.0')
  // One item per line instead of a dot-separated line that wraps mid-way (PR-130).
  expect([...footer.children].map((el) => el.textContent?.trim())).toEqual([
    `ThenTest v${version}`,
    'FSL-1.1-Apache-2.0',
    'GitHub',
  ])
  const repoLinks = within(menu).getAllByRole('link').filter((a) => a.getAttribute('href')?.includes('github.com'))
  expect(repoLinks).toHaveLength(1)
  expect(repoLinks[0]).toHaveAttribute('href', 'https://github.com/frank3ling/thentest-app')

  expect(screen.queryByRole('dialog')).toBeNull()
})

// REQ-UI-044 (PR-130): the identity block only exists for the icon rail (<1024px); above that the
// email already sits next to the avatar. Visibility is a media query, so the block is marked for it.
test('REQ-UI-044: identity block is marked as narrow-only', async () => {
  render(ProfileMenu)
  await userEvent.click(screen.getByRole('button', { name: /User menu$/ }))
  const identity = document.querySelector('.dropdown .identity')
  expect(identity).not.toBeNull()
  expect(identity).toHaveClass('narrow-only')
})

// REQ-UI-044: "Settings" goes straight to /settings/profile.
test('REQ-UI-044: Settings entry navigates to /settings/profile', async () => {
  navigate.mockClear()
  render(ProfileMenu)
  await userEvent.click(screen.getByRole('button', { name: /User menu$/ }))
  await userEvent.click(screen.getByRole('link', { name: 'Settings' }))
  expect(navigate).toHaveBeenCalledWith('/settings/profile')
})

// REQ-UI-079 (PR-132): the button's name starts with the visible email (WCAG 2.5.3 Label in Name)
// and ends with "User menu" — no aria-label overriding the visible text.
test('REQ-UI-079: profile button name is "<email> User menu"', () => {
  render(ProfileMenu)
  const btn = screen.getByRole('button', { name: 'ada.lovelace@test.local User menu' })
  expect(btn).not.toHaveAttribute('aria-label')
})

// REQ-UI-078 (PR-132): tabbing out of button and menu closes the menu.
test('REQ-UI-078: menu closes when focus leaves button and menu', async () => {
  const after = document.createElement('button')
  after.textContent = 'Next on page'
  render(ProfileMenu)
  document.body.appendChild(after)
  await userEvent.click(screen.getByRole('button', { name: /User menu$/ }))
  expect(document.querySelector('.dropdown')).not.toBeNull()

  // Moving within the menu keeps it open.
  ;(screen.getByRole('link', { name: 'Settings' }) as HTMLElement).focus()
  expect(document.querySelector('.dropdown')).not.toBeNull()

  after.focus()
  await vi.waitFor(() => expect(document.querySelector('.dropdown')).toBeNull())
  after.remove()
})
