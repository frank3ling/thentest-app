import { test, expect, type Page } from '@playwright/test'

/**
 * F-API-137 — admin API-key (system token) management, previously without E2E.
 * Selectors are derived from SettingsTokens.svelte (create form + CopyTextModal + list).
 */

async function loginAsAdmin(page: Page) {
  await page.goto('/')
  await page.fill('#email', 'admin@test.local')
  await page.fill('#password', 'testtesttest')
  await page.click('button[type="submit"]')
  await expect(page.locator('h1')).toHaveText('Dashboard')
}

test.describe('Admin Token Flow', () => {
  test('creates a system token, reveals it once, and lists it', async ({ page }) => {
    const name = `ci-token-${Date.now()}`

    await loginAsAdmin(page)
    await page.goto('/settings/tokens')

    await page.fill('input[aria-label="Token name"]', name)
    await page.click('button:has-text("Create token")')

    // The secret is shown exactly once in the copy field.
    const tokenInput = page.locator('#copy-modal-input')
    await expect(tokenInput).toBeVisible()
    const secret = await tokenInput.inputValue()
    expect(secret.length).toBeGreaterThan(20)

    // Close the modal and confirm the token is listed by name.
    await page.keyboard.press('Escape')
    await expect(page.locator('table', { hasText: name })).toBeVisible()
  })

  test('revokes a token via the confirmation dialog', async ({ page }) => {
    const name = `revoke-me-${Date.now()}`

    await loginAsAdmin(page)
    await page.goto('/settings/tokens')
    await page.fill('input[aria-label="Token name"]', name)
    await page.click('button:has-text("Create token")')
    await page.keyboard.press('Escape')

    const row = page.locator('tr', { hasText: name })
    await row.getByRole('button', { name: 'Delete' }).click() // revoke trigger
    // Confirm in the dialog (danger button label is the default "Confirm").
    await page.getByRole('button', { name: 'Confirm' }).click()

    // The row remains visible but marked revoked (strikethrough/greyed per REQ-UI-060).
    await expect(page.locator('tr.revoked', { hasText: name })).toBeVisible()
  })
})
