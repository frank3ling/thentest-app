import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import PasswordInput from './PasswordInput.svelte'

test('renders password input by default and allows toggling visibility', async () => {
  let val = 'my-secret-password'
  
  const { container } = render(PasswordInput, {
    id: 'test-pwd-input',
    value: val,
    required: true,
  })

  // Find input field inside the component container
  const input = container.querySelector('input') as HTMLInputElement
  expect(input).toBeInTheDocument()
  expect(input.value).toBe('my-secret-password')
  expect(input.type).toBe('password')

  // Find toggle visibility button
  const toggleBtn = screen.getByRole('button', { name: 'Show password' })
  expect(toggleBtn).toBeInTheDocument()

  // Click button to show password
  await userEvent.click(toggleBtn)
  expect(input.type).toBe('text')
  expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()

  // Click button again to hide
  await userEvent.click(toggleBtn)
  expect(input.type).toBe('password')
  expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument()
})
