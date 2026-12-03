import { test, expect } from '@playwright/test'

test.describe('Protocol Navigation and Details', () => {
  test.beforeEach(async ({ page }) => {
    // Log in
    await page.goto('/')
    await page.fill('#email', 'admin@test.local')
    await page.fill('#password', 'testtesttest')
    await page.click('button[type="submit"]')
    await expect(page.locator('h1')).toHaveText('Dashboard')
  })

  test('should navigate to protocol list, click an entry, and return using back button', async ({ page }) => {
    // 1. Navigate to Protocol page
    await page.click('a[href="/protocol"]')
    await expect(page.locator('h1')).toHaveText('Verification Protocol')

    // 2. Wait for the list table to render rows
    const firstRow = page.locator('tbody tr.interactive').first()
    await expect(firstRow).toBeVisible()

    // 3. Get the invariant title of the first row to verify on the detail page
    const expectedTitle = await firstRow.locator('.inv-title').innerText()

    // 4. Click the row to navigate to details
    await firstRow.click()

    // 5. Verify navigation to the protocol detail view
    // Protocol IDs are UUIDs since F-API-170 (seed no longer uses PROT-NNN).
    expect(page.url()).toMatch(/\/protocol\/run\/[0-9a-f-]{36}$/)
    await expect(page.locator('.detail-view')).toBeVisible()
    await expect(page.locator('h2').first()).toHaveText('Statement')

    // 6. Click "Back to List" button
    await page.getByRole('button', { name: '← Back to List' }).click()

    // 7. Verify we are back on the Protocol list view
    await expect(page.locator('h1')).toHaveText('Verification Protocol')
    await expect(page.url()).toMatch(/\/protocol$/)
  })
})
