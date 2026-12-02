import { test, expect, type Page } from '@playwright/test'

// REQ-UI-073 / REQ-A11Y-004 (PR-127, F-DOC-016): below 1024 CSS-px the sidebar collapses to an
// icon rail of at most 64px. Every entry keeps its text as accessible name.
// REQ-A11Y-004 / REQ-A11Y-017 (PR-129, F-FE-086): at 400 % zoom on a 1280px window (320 CSS-px)
// no page scrolls sideways (tables may scroll in their own container), and no invariant title
// shrinks below 64px.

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

async function seedIds(page: Page) {
  return page.evaluate(async () => {
    const inv = (await (await fetch('/api/v1/invariants?limit=1')).json()).data[0].id as string
    const prot = (await (await fetch('/api/v1/protocol?limit=1')).json()).data[0].id as string
    return { inv, prot }
  })
}

async function appRoutes(page: Page) {
  const { inv, prot } = await seedIds(page)
  return [
    '/dashboard', '/review', '/active', '/inactive', '/archived', '/protocol', '/create',
    '/settings/profile', '/settings/users', '/settings/tokens', '/playground', '/not-a-page',
    `/inv/${inv}`, `/inv/${inv}/edit`, `/protocol/run/${inv}`, `/protocol/${prot}`,
  ]
}

const PUBLIC_ROUTES = ['/login', '/reset/some-token', '/invite/some-token']

async function open(page: Page, route: string) {
  await page.goto(route)
  await expect(page.locator('main')).toBeVisible()
  await page.waitForLoadState('networkidle')
}

async function narrowestTitle(page: Page, selector: string) {
  const widths = await page.locator(selector).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width))
  expect(widths.length, selector).toBeGreaterThan(0)
  return Math.min(...widths)
}

for (const width of [640, 320]) {
  test.describe(`Reflow at ${width} CSS-px (REQ-A11Y-004)`, () => {
    test('no route scrolls the page sideways, the icon rail stays', async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await login(page)
      for (const route of await appRoutes(page)) {
        await open(page, route)
        expect(await sidebarWidth(page), route).toBeLessThanOrEqual(64)
        expect(await pageOverflow(page), route).toBeLessThanOrEqual(0)
      }
      await page.context().clearCookies()
      for (const route of PUBLIC_ROUTES) {
        await page.goto(route)
        await page.waitForLoadState('networkidle')
        expect(await pageOverflow(page), route).toBeLessThanOrEqual(0)
      }
    })
  })
}

test('320px: invariant titles stay at least 64px wide (REQ-A11Y-017)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await login(page)
  const { inv } = await seedIds(page)

  await open(page, '/active')
  expect(await narrowestTitle(page, 'td.col-title')).toBeGreaterThanOrEqual(64)

  await open(page, '/dashboard')
  expect(await narrowestTitle(page, '.row-main')).toBeGreaterThanOrEqual(64)

  await open(page, '/protocol')
  expect(await narrowestTitle(page, 'td.col-invariant')).toBeGreaterThanOrEqual(64)

  await open(page, `/inv/${inv}`)
  const h1 = await page.locator('main h1').boundingBox()
  expect(h1?.width ?? 0).toBeGreaterThanOrEqual(64)
  expect((h1?.x ?? 0) + (h1?.width ?? 0)).toBeLessThanOrEqual(320)
})

test('640px: navigation entries reachable by name', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 900 })
  await login(page)
  // Wait for the dashboard lists, so the exact-name lookups below run against the full page.
  await open(page, '/dashboard')
  for (const name of ['Dashboard', 'Protocol', 'Review', 'Active', 'Inactive', 'Archived']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${name}`) })).toBeVisible()
  }
  await expect(page.getByRole('link', { name: 'Create', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'ThenTest', exact: true })).toBeVisible()
  // Name starts with the email, ends with "User menu" (REQ-UI-079, PR-132).
  await expect(page.getByRole('button', { name: /^admin@test\.local User menu$/ })).toBeVisible()

  // Settings variant (REQ-UI-047, PR-130): groups keep their names, entries reachable by name.
  // Same test as above on purpose: login is rate-limited to 20 per 15 minutes (auth.ts).
  await open(page, '/settings/users')
  await expect(page.getByRole('list', { name: 'Account' })).toBeAttached()
  await expect(page.getByRole('list', { name: 'Administration' })).toBeAttached()
  for (const name of ['Password', 'Users', 'API keys']) {
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('link', { name: 'Users', exact: true })).toHaveAttribute('aria-current', 'page')

  // REQ-A11Y-018/-019 (PR-132): after a route change — click or browser back — focus is on <main>,
  // which carries the page topic as its name. Same test on purpose: login budget (see above).
  await page.getByRole('link', { name: 'API keys', exact: true }).click()
  await expect(page.getByRole('main', { name: 'API keys — Settings' })).toBeFocused()
  await page.goBack()
  await expect(page.getByRole('main', { name: 'Users — Settings' })).toBeFocused()

  // Narrow window: the user table scrolls inside its wrapper instead of squeezing cells, so every
  // row keeps one line and every cell — the action buttons included — fills its row (PR-130).
  await expect(page.locator('tbody tr').first()).toBeVisible()
  const rows = await page.locator('tbody tr').evaluateAll((trs) =>
    trs.map((tr) => {
      const rowH = tr.getBoundingClientRect().height
      return {
        rowH,
        cellsFillRow: [...tr.querySelectorAll('td')].every(
          (td) => getComputedStyle(td).display === 'table-cell' && Math.abs(td.getBoundingClientRect().height - rowH) < 1,
        ),
      }
    }),
  )
  expect(rows.every((r) => r.cellsFillRow)).toBe(true)
  expect(new Set(rows.map((r) => Math.round(r.rowH))).size).toBe(1)
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
})

test('1280px: the 200px sidebar stays as before', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await login(page)
  // REQ-A11Y-016 (F-FE-090): the document title follows the route.
  await expect(page).toHaveTitle('Dashboard — ThenTest')
  expect(await sidebarWidth(page)).toBe(200)
  await page.goto('/settings/tokens')
  await expect(page).toHaveTitle('API keys — Settings — ThenTest')
  await expect(page.locator('.sidebar .brand')).toHaveText('ThenTest')
})
