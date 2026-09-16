import { test, expect } from '@playwright/test'

test.describe('UI Component Library (Storybook Light)', () => {
  test.beforeEach(async ({ page }) => {
    // Log in
    await page.goto('/')
    await page.fill('#email', 'admin@test.local')
    await page.fill('#password', 'testtesttest')
    await page.click('button[type="submit"]')
    await expect(page.locator('h1')).toHaveText('Dashboard')
    
    // Navigate to Playground
    await page.goto('/playground')
    await expect(page.locator('h1')).toHaveText('Developer Playground')
  })

  test('should render all sections and components', async ({ page }) => {
    // Verify sections exist
    await expect(page.locator('#section-panel')).toBeVisible()
    await expect(page.locator('#section-button')).toBeVisible()
    await expect(page.locator('#section-filters')).toBeVisible()
    await expect(page.locator('#section-banners')).toBeVisible()
    await expect(page.locator('#section-modal')).toBeVisible()
    await expect(page.locator('#section-tables')).toBeVisible()
    await expect(page.locator('#section-pagination')).toBeVisible()

    // Verify Panels are rendered
    const panels = page.locator('#section-panel .panel')
    await expect(panels).toHaveCount(4)

    // Verify Buttons are rendered
    await expect(page.getByRole('button', { name: 'Primary', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Secondary', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Danger', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ghost', exact: true })).toBeVisible()
    
    // Verify Disabled Button behaves correctly
    const disabledBtn = page.getByRole('button', { name: 'Primary Disabled', exact: true })
    await expect(disabledBtn).toBeDisabled()

    // Verify Loading Button is disabled and shows spinner
    const loadingBtn = page.getByRole('button', { name: 'Primary Loading', exact: true })
    await expect(loadingBtn).toBeDisabled()
    await expect(loadingBtn.locator('.spinner')).toBeVisible()

    // Verify Demo Table is rendered
    const tableRows = page.locator('#section-tables tbody tr')
    await expect(tableRows).toHaveCount(3)
  })

  test('should toggle FilterSelect active state on value choice', async ({ page }) => {
    const filterSelect = page.locator('#section-filters select')
    const display = page.locator('#filter-value-display')
    const resetBtn = page.getByRole('button', { name: 'Reset Filter', exact: true })

    // Initial state: not active
    await expect(filterSelect).not.toHaveClass(/active/)
    await expect(display).toHaveText('—')
    await expect(resetBtn).toBeDisabled()

    // Select "Critical"
    await filterSelect.selectOption('critical')

    // Active styling should apply
    await expect(filterSelect).toHaveClass(/active/)
    await expect(display).toHaveText('critical')
    await expect(resetBtn).not.toBeDisabled()

    // Click Reset
    await resetBtn.click()

    // Should return to clean state
    await expect(filterSelect).not.toHaveClass(/active/)
    await expect(display).toHaveText('—')
    await expect(resetBtn).toBeDisabled()
  })

  test('should handle Modal open, close, escape-key, and focus-trap', async ({ page }) => {
    const openBtn = page.locator('#open-modal-btn')
    const modalBackdrop = page.locator('.modal-backdrop')
    // The title's id is generated per-instance (`modal-title-${crypto.randomUUID()}`,
    // F-FE-050 — so two simultaneously mounted dialogs never collide on
    // aria-labelledby), so it can't be selected by a static id.
    const modalTitle = page.getByRole('heading', { name: 'Visual Test Modal' })
    const cancelBtn = page.locator('#modal-cancel-btn')

    // Initial: closed
    await expect(modalBackdrop).not.toBeVisible()

    // Open
    await openBtn.click()
    await expect(modalBackdrop).toBeVisible()
    await expect(modalTitle).toBeVisible()

    // Verify focus is trapped inside modal (first input should be focused)
    const firstInput = page.locator('input[placeholder="Fokus-Eingabefeld 1"]')
    await expect(firstInput).toBeFocused()

    // Close using cancel button
    await cancelBtn.click()
    await expect(modalBackdrop).not.toBeVisible()

    // Open again to test Escape key
    await openBtn.click()
    await expect(modalBackdrop).toBeVisible()

    // Press Escape
    await page.keyboard.press('Escape')
    await expect(modalBackdrop).not.toBeVisible()

    // Verify focus is restored to the triggering button
    await expect(openBtn).toBeFocused()
  })

  test('should auto-dismiss success banner and keep error banner', async ({ page }) => {
    const toggleBtn = page.getByRole('button', { name: 'Toggle / Re-trigger Banners', exact: true })
    
    // Ensure banners are showing
    await expect(page.locator('.banner.success')).toBeVisible()
    await expect(page.locator('.banner.error')).toBeVisible()

    // Success banner should auto-dismiss, error banner should remain visible
    await expect(page.locator('.banner.success')).not.toBeVisible({ timeout: 5000 })
    await expect(page.locator('.banner.error')).toBeVisible()

    // Re-trigger banners
    await toggleBtn.click() // turn off
    await expect(page.locator('.banner.success')).not.toBeVisible()
    
    await toggleBtn.click() // turn back on
    await expect(page.locator('.banner.success')).toBeVisible()
    await expect(page.locator('.banner.error')).toBeVisible()
  })
})
