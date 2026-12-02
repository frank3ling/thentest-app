import { test, expect, type Page } from '@playwright/test'

// REQ-UI-073 / REQ-A11Y-004 (PR-127, F-DOC-016): below 1024 CSS-px the sidebar collapses to an
// icon rail of at most 64px, so that 200 % zoom on a 1280px window (640 CSS-px) needs no
// horizontal page scroll. Every entry keeps its text as accessible name.

async function login(page: Page) {
  await page.goto('/')
  await page.fill('#email', 'admin@test.local')
  await page.fill('#password', 'testtesttest')
  await page.click('button[type="submit"]')
  await expect(page.locator('h1')).toHaveText('Dashboard')
}

async function pageOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

async function sidebarWidth(page: Page) {
  return (await page.locator('nav.sidebar').boundingBox())?.width ?? 0
}

test.describe('Reflow at 200 % zoom (REQ-A11Y-004, REQ-UI-073)', () => {
  test('640px: icon rail, no horizontal page scroll, entries reachable by name', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 900 })
    await login(page)

    for (const route of ['/dashboard', '/protocol', '/active', '/settings/users']) {
      await page.goto(route)
      await expect(page.locator('main')).toBeVisible()
      await page.waitForLoadState('networkidle')
      expect(await sidebarWidth(page), route).toBeLessThanOrEqual(64)
      expect(await pageOverflow(page), route).toBeLessThanOrEqual(0)
    }

    await page.goto('/dashboard')
    for (const name of ['Dashboard', 'Protocol', 'Review', 'Active', 'Inactive', 'Archived']) {
      await expect(page.getByRole('tab', { name: new RegExp(`^${name}`) })).toBeVisible()
    }
    await expect(page.getByRole('link', { name: 'Create' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'ThenTest' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible()
  })

  test('1280px: the 200px sidebar stays as before', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await login(page)
    expect(await sidebarWidth(page)).toBe(200)
    await expect(page.locator('.sidebar .brand')).toHaveText('ThenTest')
  })
})
