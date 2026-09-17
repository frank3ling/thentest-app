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
    await expect(page.locator('.modal-backdrop')).not.toBeVisible()
    await expect(page.locator('table', { hasText: name })).toBeVisible()
  })

  test('revokes a token via the confirmation dialog', async ({ page }) => {
    const name = `revoke-me-${Date.now()}`

    await loginAsAdmin(page)
    await page.goto('/settings/tokens')
    await page.fill('input[aria-label="Token name"]', name)
    await page.click('button:has-text("Create token")')

    // Wait for the copy-secret modal to actually mount before closing it —
    // otherwise Escape can fire before its keydown listener attaches and the
    // modal silently stays open, blocking every later click (F-FE-059).
    await expect(page.locator('#copy-modal-input')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.modal-backdrop')).not.toBeVisible()

    const row = page.locator('tr', { hasText: name })
    await row.getByRole('button', { name: 'Delete' }).click() // revoke trigger
    // Confirm in the dialog (danger button label is the default "Confirm").
    await page.getByRole('button', { name: 'Confirm' }).click()

    // Revoked tokens are hidden by default (SettingsTokens.svelte filters them
    // out unless "Show inactive keys" is checked) — surface it, then the row
    // is visible but marked revoked (strikethrough/greyed per REQ-UI-060).
    await page.getByRole('checkbox', { name: 'Show inactive keys' }).check()
    await expect(page.locator('tr.revoked', { hasText: name })).toBeVisible()
  })

  test('rotates a token and shows the grace-period hint (PR-104)', async ({ page }) => {
    const name = `rotate-me-${Date.now()}`

    await loginAsAdmin(page)
    await page.goto('/settings/tokens')
    await page.fill('input[aria-label="Token name"]', name)
    await page.click('button:has-text("Create token")')

    await expect(page.locator('#copy-modal-input')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.modal-backdrop')).not.toBeVisible()

    const row = page.locator('tr', { hasText: name })
    await row.getByRole('button', { name: 'Rotate' }).click()

    // A new secret is shown, distinct from a plain create — reuses the same
    // CopyTextModal one-time-reveal pattern.
    await expect(page.getByText('System token rotated')).toBeVisible()
    const newSecret = await page.locator('#copy-modal-input').inputValue()
    expect(newSecret.length).toBeGreaterThan(20)

    await page.keyboard.press('Escape')
    await expect(page.locator('.modal-backdrop')).not.toBeVisible()

    // The row now shows a grace-period hint naming when the old secret expires.
    await expect(row.getByText('Previous key valid until')).toBeVisible()
  })
})
