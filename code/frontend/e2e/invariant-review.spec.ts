import { test, expect, type Page } from '@playwright/test'

/**
 * PR-102 / REQ-UI-071 / INV-UI-013 — batch review action on the Review tab.
 * The human still authorizes every status transition individually server-side
 * (one PATCH /status per item); this only lets one click cover many rows.
 */

async function loginAsAdmin(page: Page) {
  await page.goto('/')
  await page.fill('#email', 'admin@test.local')
  await page.fill('#password', 'testtesttest')
  await page.click('button[type="submit"]')
  await expect(page.locator('h1')).toHaveText('Dashboard')
}

async function createPendingInvariant(page: Page, title: string) {
  await page.goto('/create')
  await page.fill('#f-title', title)
  await page.fill('#f-statement', 'E2E batch-review test statement.')
  await page.selectOption('#f-severity', 'low')
  await page.fill('#f-ref', 'https://github.com/thentest/thentest/issues/1')
  await page.fill('#f-assertion', 'n/a')
  await page.fill('#f-failure', 'n/a')
  await page.click('button[type="submit"]')
  await expect(page.locator('.status-badge')).toHaveText('Pending')
}

test.describe('Batch Review Action', () => {
  test('selecting rows shows the bulk-action bar, and bulk-activate moves them to Active', async ({ page }) => {
    await loginAsAdmin(page)

    const nameA = `batch-review-a-${Date.now()}`
    const nameB = `batch-review-b-${Date.now()}`
    await createPendingInvariant(page, nameA)
    await createPendingInvariant(page, nameB)

    await page.goto('/review')

    const rowA = page.locator('tr', { hasText: nameA })
    const rowB = page.locator('tr', { hasText: nameB })
    await rowA.getByRole('checkbox').click()
    await rowB.getByRole('checkbox').click()

    const bar = page.getByRole('toolbar', { name: 'Batch review actions' })
    await expect(bar).toContainText('2 selected')

    await bar.getByRole('button', { name: 'Activate' }).click()

    // Both rows leave the Review list once activated.
    await expect(page.locator('tr', { hasText: nameA })).not.toBeVisible()
    await expect(page.locator('tr', { hasText: nameB })).not.toBeVisible()

    await page.goto('/active')
    await expect(page.locator('tr', { hasText: nameA })).toBeVisible()
    await expect(page.locator('tr', { hasText: nameB })).toBeVisible()
  })

  test('checkbox click does not navigate to the detail view', async ({ page }) => {
    await loginAsAdmin(page)
    const name = `batch-review-nav-${Date.now()}`
    await createPendingInvariant(page, name)

    await page.goto('/review')
    const row = page.locator('tr', { hasText: name })
    await row.getByRole('checkbox').click()

    await expect(page).toHaveURL(/\/review$/)
    await expect(row.getByRole('checkbox')).toBeChecked()
  })

  test('no bulk-action bar or checkboxes outside the Review tab', async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto('/active')

    await expect(page.getByRole('toolbar', { name: 'Batch review actions' })).not.toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Select all on this page' })).not.toBeVisible()
  })
})
