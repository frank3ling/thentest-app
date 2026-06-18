import { test, expect } from '@playwright/test'

test.describe('Invariant Lifecycle Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Log in before each test in this suite
    await page.goto('/')
    await page.fill('#email', 'admin@test.local')
    await page.fill('#password', 'testtesttest')
    await page.click('button[type="submit"]')
    await expect(page.locator('h1')).toHaveText('System Dashboard')
  })

  test('should create, activate, edit, and archive an invariant', async ({ page }) => {
    // 1. Navigate to Create page
    await page.click('a[href="/create"]')
    await expect(page.locator('h1')).toHaveText('Create Invariant')

    // 2. Fill the form fields
    const uniqueTitle = `E2E Test Invariant - ${Date.now()}`
    await page.fill('#f-title', uniqueTitle)
    await page.fill('#f-statement', 'An automated test statement checking frontend behavior.')
    await page.selectOption('#f-severity', 'critical')
    await page.fill('#f-ref', 'https://github.com/thentest/thentest/issues/123')
    await page.fill('#f-assertion', '### The assertion block\n- Item 1\n- Item 2')
    await page.fill('#f-failure', '### The failure indicator\n- Item fails')
    await page.fill('#f-precondition', 'Precondition exists')
    await page.fill('#f-hint', 'Some hint to verify')

    // 3. Save the invariant
    await page.click('button[type="submit"]')

    // 4. Verify it redirects to detail view and is in 'Pending' status
    await expect(page.locator('.header-main h1')).toHaveText(uniqueTitle)
    await expect(page.locator('.status-badge')).toHaveText('Pending')

    // 5. Transition: Activate (pending -> active)
    await page.click('button:has-text("Activate")')
    // Wait for reloading and check updated status
    await expect(page.locator('.status-badge')).toHaveText('Active')

    // 6. Navigate to Edit page
    await page.click('button:has-text("Edit Specification")')
    await expect(page.locator('h1')).toHaveText('Edit Invariant')

    // 7. Modify the title and save
    const editedTitle = `${uniqueTitle} (Edited)`
    await page.fill('#f-title', editedTitle)
    await page.click('button[type="submit"]')

    // 8. Verify the updated title is displayed in the detail view
    await expect(page.locator('.header-main h1')).toHaveText(editedTitle)

    // 9. Transition: Archive (active -> archived)
    await page.click('button:has-text("Archive")')
    await expect(page.locator('.status-badge')).toHaveText('Archived')

    // 10. Verify that "Edit Specification" button is no longer visible on archived status
    await expect(page.locator('button:has-text("Edit Specification")')).not.toBeVisible()

    // 11. Transition: Reactivate (archived -> pending)
    await page.click('button:has-text("Reactivate")')
    await expect(page.locator('.status-badge')).toHaveText('Pending')
    await expect(page.locator('button:has-text("Edit Specification")')).toBeVisible()
  })
})
