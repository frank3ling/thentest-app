import { expect, test } from 'vitest'
import { navigate, parseRoute } from './router.svelte'

// invariant-management-ui.md, scenario "Unknown path shows a not-found page" — also below /settings.
test('unknown settings page resolves to not-found', () => {
  navigate('/settings/does-not-exist')
  expect(parseRoute()).toEqual({ route: 'not-found' })
})

// REQ-UI-046: /settings redirects to the profile page; known pages keep resolving.
test('REQ-UI-046: /settings and known settings pages resolve', () => {
  navigate('/settings')
  expect(parseRoute()).toEqual({ route: 'settings', param: 'profile' })
  for (const page of ['profile', 'users', 'tokens']) {
    navigate(`/settings/${page}`)
    expect(parseRoute()).toEqual({ route: 'settings', param: page })
  }
})
