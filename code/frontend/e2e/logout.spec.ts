import { test, expect } from '@playwright/test'

/**
 * F-API-137 — logout is a critical flow and was previously uncovered by E2E.
 * Reuses the known-good login selectors from auth.spec.ts.
 */

async function login(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.fill('#email', 'admin@test.local')
  await page.fill('#password', 'testtesttest')
  await page.click('button[type="submit"]')
  await expect(page.locator('h1')).toHaveText('Dashboard')
}

test.describe('Logout Flow', () => {
  test('signs out and returns to the login screen', async ({ page }) => {
    await login(page)

    // Open the user dropdown (avatar button) and click Sign out.
    await page.getByRole('button', { name: /User menu$/ }).click()
    await page.click('button:has-text("Sign out")')

    // Back on the login page: the login form is visible again.
    await expect(page.locator('#email')).toBeVisible()
    await expect(page.locator('h1')).toHaveText('ThenTest')
  })

  test('a protected route redirects to login after logout', async ({ page }) => {
    await login(page)
    await page.getByRole('button', { name: /User menu$/ }).click()
    await page.click('button:has-text("Sign out")')

    // Attempting to reach the app again lands on the login form (session cleared).
    await page.goto('/')
    await expect(page.locator('#email')).toBeVisible()
  })
})
