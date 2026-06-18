import { test, expect } from '@playwright/test'

test.describe('Authentication Flow', () => {
  test('should show validation or login error on incorrect credentials', async ({ page }) => {
    await page.goto('/')
    
    // Check that we are on the login page (h1 says ThenTest)
    await expect(page.locator('h1')).toHaveText('ThenTest')
    
    // Fill in incorrect credentials
    await page.fill('#email', 'nonexistent@test.local')
    await page.fill('#password', 'wrongpassword')
    
    // Click submit
    await page.click('button[type="submit"]')
    
    // Error message should appear (api.ts returns 'Email or password incorrect.')
    const errorAlert = page.locator('.error[role="alert"]')
    await expect(errorAlert).toBeVisible()
    await expect(errorAlert).toContainText('Email or password incorrect.')
  })

  test('should log in successfully with correct credentials', async ({ page }) => {
    await page.goto('/')
    
    // Fill in correct credentials
    await page.fill('#email', 'admin@test.local')
    await page.fill('#password', 'testtesttest')
    
    // Click submit
    await page.click('button[type="submit"]')
    
    // Wait for the page title/heading to transition to "System Dashboard" (indicates successful login)
    await expect(page.locator('h1')).toHaveText('System Dashboard')
    
    // The URL should be / or /dashboard
    expect(page.url()).toMatch(/.*\/(dashboard)?$/)
    
    // Sidebar should now be visible and active tab is Dashboard
    const dashboardTab = page.locator('nav.sidebar a.active')
    await expect(dashboardTab).toContainText('Dashboard')
    
    // Header brand is shown
    await expect(page.locator('header .brand')).toHaveText('ThenTest')
  })
})
