import { render, screen } from '@testing-library/svelte'
import { expect, test } from 'vitest'
import AttachmentCard from './AttachmentCard.svelte'

// INV-PROT-007 (PR-133): only http(s) attachment URLs become links or media; everything else —
// including schemes obfuscated with control characters — is shown as blocked.
test.each([
  'javascript:alert(1)',
  'java\tscript:alert(1)',
  ' JAVASCRIPT:alert(1)',
  'vbscript:msgbox(1)',
  'data:text/html,x',
  'file:///etc/passwd',
  '//evil.example/x',
  'not a url',
])('INV-PROT-007: %j is blocked, no link', (url) => {
  render(AttachmentCard, { attachments: [{ url, type: 'other', name: 'a' }] })
  expect(screen.getByText('Blocked (Unsafe URL scheme)')).toBeInTheDocument()
  expect(screen.queryByRole('link')).toBeNull()
})

test.each(['https://example.com/log.txt', 'http://localhost:3000/log.txt'])(
  'INV-PROT-007: %j is shown as link',
  (url) => {
    render(AttachmentCard, { attachments: [{ url, type: 'log', name: 'a' }] })
    expect(screen.getByRole('link')).toHaveAttribute('href', url)
  },
)
