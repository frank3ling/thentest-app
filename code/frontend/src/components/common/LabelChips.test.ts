import { render, screen } from '@testing-library/svelte'
import { expect, test, vi } from 'vitest'

import LabelChips from './LabelChips.svelte'

// WCAG 4.1.2: aria-label on a <span> without a role is not announced. The "+N" chip is hidden
// from assistive technology and carries its meaning as screen-reader-only text (F-FE-084 pattern).
test('"+N" names the hidden labels as text, not as aria-label on a span', () => {
  const { container } = render(LabelChips, {
    props: {
      labels: { a: '1', b: '2', c: '3', d: '4', e: '5' },
      activeKey: '',
      activeValue: '',
      onselect: vi.fn(),
      variant: 'chip',
    },
  })
  const more = screen.getByText('+2')
  expect(more).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelector('span[aria-label]')).toBeNull()
  expect(screen.getByText('2 more labels: d:4, e:5')).toHaveClass('sr-only')
})
