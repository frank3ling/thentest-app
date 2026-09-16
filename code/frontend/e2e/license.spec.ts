import { test, expect, type Page } from '@playwright/test'

/**
 * F-FE-053, REQ-UI-065/067 — License settings page, previously entirely unbuilt
 * (no nav entry, no route, no backend endpoint).
 */

async function loginAsAdmin(page: Page) {
  await page.goto('/')
  await page.fill('#email', 'admin@test.local')
  await page.fill('#password', 'testtesttest')
  await page.click('button[type="submit"]')
  await expect(page.locator('h1')).toHaveText('Dashboard')
}

test.describe('License Settings Page', () => {
  test('shows Free tier and an Upgrade CTA by default', async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto('/settings/license')

    await expect(page.locator('h2')).toHaveText('License')
    await expect(page.locator('.tier-badge')).toHaveText('Free Tier')
    await expect(page.locator('button:has-text("Upgrade to Pro")')).toBeVisible()
  })

  test('is reachable from the Settings sidebar', async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto('/settings/profile')

    await page.click('a:has-text("License")')
    await expect(page).toHaveURL(/\/settings\/license$/)
    await expect(page.locator('h2')).toHaveText('License')
  })
})
