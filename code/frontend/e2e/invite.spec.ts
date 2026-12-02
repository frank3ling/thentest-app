import { test, expect, type Page } from '@playwright/test'

/**
 * F-API-137 — invite + registration is a critical flow previously without E2E.
 * Selectors are derived from SettingsUsers.svelte (invite form + CopyTextModal)
 * and Invite.svelte (redeem form).
 */

async function loginAsAdmin(page: Page) {
  await page.goto('/')
  await page.fill('#email', 'admin@test.local')
  await page.fill('#password', 'testtesttest')
  await page.click('button[type="submit"]')
  await expect(page.locator('h1')).toHaveText('Dashboard')
}

async function logout(page: Page) {
  await page.getByRole('button', { name: /User menu$/ }).click()
  await page.click('button:has-text("Sign out")')
  await expect(page.locator('#email')).toBeVisible()
}

test.describe('Invite & Registration Flow', () => {
  test('admin invites a user who then sets a password and logs in', async ({ page }) => {
    const email = `invitee-${Date.now()}@test.local`
    const password = 'InviteePassword123!'

    await loginAsAdmin(page)
    await page.goto('/settings/users')

    // Create the invite.
    await page.fill('input[aria-label="Email for invite"]', email)
    await page.click('button:has-text("Invite user")')

    // The invite URL is shown once in a read-only copy field.
    const inviteInput = page.locator('#copy-modal-input')
    await expect(inviteInput).toBeVisible()
    const inviteUrl = await inviteInput.inputValue()
    expect(inviteUrl).toContain('/invite/')

    // Close the invite-copy modal before navigating away — otherwise its
    // backdrop stays on top of the page and blocks the next click (F-FE-059).
    await page.keyboard.press('Escape')
    await expect(page.locator('.modal-backdrop')).not.toBeVisible()

    // Redeem the invite as the new user.
    await logout(page)
    await page.goto(new URL(inviteUrl).pathname)
    await expect(page.locator('h1')).toHaveText('Set your password')
    await page.fill('#password', password)
    await page.fill('#confirm', password)
    await page.click('button[type="submit"]')

    // Redeeming shows a success message with a manual link to /login — it
    // does not auto-redirect.
    await expect(page.getByText('Password set successfully.')).toBeVisible()
    await page.getByRole('link', { name: 'Sign in now →' }).click()

    // After redeeming, the new user can log in with the chosen password.
    await expect(page.locator('#email')).toBeVisible({ timeout: 10_000 })
    await page.fill('#email', email)
    await page.fill('#password', password)
    await page.click('button[type="submit"]')
    await expect(page.locator('h1')).toHaveText('Dashboard')
  })
})
