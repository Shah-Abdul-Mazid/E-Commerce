import { test, expect, type Locator, type Page } from '@playwright/test'

const sizes = [
  [320, 568], [360, 800], [375, 667], [390, 844], [393, 852], [430, 932],
  [844, 390], [768, 1024], [820, 1180], [1024, 768], [1280, 720], [1366, 768],
  [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440],
]
const menu = (page: Page) => page.getByRole('button', { name: 'Open navigation menu' })
const theme = (page: Page) => page.getByRole('combobox', { name: 'Theme' })
const fab = (page: Page) => page.getByRole('link', { name: 'Chat on WhatsApp' })
const links = ['Packages & Bundles', 'B.Sc. CSE Courses', 'Single Tools', 'NexusPay Bill Memo', 'Client Portal']

test.beforeEach(async ({ context }) => {
  // Use the bundled catalog. Browser tests never need the live services.
  await context.route('**/api/v1/**', route => route.fulfill({ json: [] }))
  if (!process.env.LAYOUT_WEB_FONTS) {
    await context.route('https://fonts.**/*', route => route.abort())
  }
})

async function load(page: Page) {
  await page.goto('/')
  await expect(page.locator('header')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  if (process.env.LAYOUT_WEB_FONTS) {
    expect(await page.evaluate(() => [...document.fonts].some(font =>
      font.family.includes('Plus Jakarta Sans') && font.status === 'loaded',
    ))).toBe(true)
  }
}

async function target(locator: Locator, minimum: number) {
  const rect = await locator.boundingBox()
  expect(rect?.width).toBeGreaterThanOrEqual(minimum)
  expect(rect?.height).toBeGreaterThanOrEqual(minimum)
}

async function checkHeader(page: Page) {
  const header = page.locator('header')
  const home = header.getByRole('button', { name: /EZOPY TECH MART/ })
  await expect(home).toContainText('Academic & AI Cloud Hub')
  await expect(home.locator('img')).toBeVisible()
  await expect(header).toHaveCSS('position', 'sticky')
  await expect(header).toHaveCSS('z-index', '40')
  const brandFits = await home.evaluate(el => {
    const title = el.querySelector('img + span > span')!
    const rect = title.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(title)
    const text = range.getBoundingClientRect()
    return text.left >= rect.left - 1 && text.right <= rect.right + 1 &&
      text.height < 2 * parseFloat(getComputedStyle(title).lineHeight) &&
      el.parentElement!.offsetHeight === 64
  })
  expect(brandFits).toBe(true)
  expect(await header.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
}

for (const [width, height] of sizes) {
  for (const mode of ['light', 'night']) {
    const name = `${width}x${height}-${mode}`
    test(name, async ({ page }) => {
      const capture = (part: string) => page.screenshot({
        path: `layout-evidence/after/${name}-${part}.png`, animations: 'disabled',
      })
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.setViewportSize({ width, height })
      await load(page)
      await theme(page).selectOption(mode)
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode === 'night' ? 'dark' : 'light')
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover')
      await expect(page).toHaveTitle('EZOPY TECH MART')
      await checkHeader(page)
      await target(page.getByRole('button', { name: 'Cart', exact: true }), 44)
      await target(fab(page), 48)
      await expect(fab(page)).toHaveAttribute('href', 'https://wa.me/8801531329222')
      await expect(fab(page)).toHaveAttribute('rel', 'noopener noreferrer')
      const strip = page.getByRole('region', { name: /preferences/ })
      await expect(strip).toContainText('BDT (৳)')
      await expect(strip.getByLabel('Language')).toHaveValue('en')
      expect((await strip.boundingBox())!.height).toBeLessThanOrEqual(54)
      await capture('header')

      const trigger = menu(page)
      if (width <= 1024) await expect(trigger).toBeVisible()
      if (width >= 1440) await expect(trigger).toHaveCount(0)
      if (await trigger.isVisible()) {
        await target(trigger, 44)
        await trigger.click()
        const dialog = page.getByRole('dialog', { name: /Navigation menu/ })
        await expect(dialog).toHaveAttribute('aria-modal', 'true')
        await expect(page.locator('#root')).toHaveJSProperty('inert', true)
        await expect(page.locator('[aria-label="Chat on WhatsApp"]')).toHaveCount(0)
        const close = dialog.getByLabel('Close navigation menu')
        await target(close, 44)
        await expect(close).toBeFocused()
        const input = dialog.getByRole('textbox')
        expect(await input.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)
        const nav = dialog.getByRole('navigation')
        await expect(nav.getByRole('button')).toHaveText(links)
        expect(await nav.getByRole('button').evaluateAll(rows => rows.every(row => row.clientHeight >= 48))).toBe(true)
        const active = nav.locator('[aria-current="page"]')
        await expect(active).toHaveText('Packages & Bundles')
        await expect(active).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        const cta = dialog.getByText('Sign In / Create Account')
        await expect(cta).toBeInViewport({ ratio: 1 })
        await capture('drawer')
        await page.keyboard.press('Shift+Tab')
        await expect(cta).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(close).toBeFocused()
        await input.fill('CSE103')
        await dialog.getByLabel('Clear search').click()
        await expect(input).toHaveValue('')
        await expect(input).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(trigger).toBeFocused()
        await expect(page.locator('#root')).toHaveJSProperty('inert', false)
      } else {
        const nav = page.getByRole('navigation', { name: 'Main navigation' })
        await expect(nav.getByRole('button')).toHaveText(links)
        await expect(nav.locator('[aria-current="page"]')).toHaveText('Packages & Bundles')
      }

      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      const footer = page.locator('footer')
      const copyright = footer.getByText(/^© 2026/)
      await expect(copyright).toHaveText('© 2026 EZOPY TECH MART. Developed by Shah Abdul Mazid. All rights reserved.')
      await expect(footer.getByRole('listitem')).toHaveText(['SSLCommerz', 'bKash', 'Nagad', 'Rocket', 'NexusPay', 'Cards'])
      expect(await footer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect(await footer.locator('.grid').first().evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length))
        .toBe(width < 640 ? 1 : width < 1024 ? 2 : 4)
      const lastText = await copyright.evaluate(el => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return range.getBoundingClientRect().right
      })
      expect(lastText).toBeLessThan((await fab(page).boundingBox())!.x)
      expect((await page.locator('header').boundingBox())!.y).toBe(0)
      await capture('footer')
      expect(errors).toEqual([])
    })
  }
}

test('home and packages open the same bundle catalog and courses remain accessible', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const heading = page.getByRole('heading', { level: 1 })
  const current = page.locator('header [aria-current="page"]')
  const cards = page.locator('#products-grid-section h3')
  await load(page)
  await expect(heading).toHaveText('Packages & Bundles')
  await expect(current).toHaveText('Packages & Bundles')
  await expect(page.getByRole('button', { name: /Packages & Bundles/, pressed: true })).toBeVisible()
  await expect(cards.first()).toHaveText('Standard AI Research Pack')
  const packages = await cards.allTextContents()
  for (const path of ['/packages', '/home', '/home/']) {
    await page.goto(path)
    await expect(heading).toHaveText('Packages & Bundles')
    await expect(current).toHaveText('Packages & Bundles')
    await expect(cards).toHaveText(packages)
  }
  await page.getByRole('button', { name: 'View packages', exact: true }).click()
  await expect(cards.first()).toBeInViewport()
  await page.locator('header').getByText('B.Sc. CSE Courses').click()
  await expect(current).toHaveText('B.Sc. CSE Courses')
  await expect(heading).toContainText('Computer Science')
  await page.locator('header').getByRole('button', { name: /EZOPY TECH MART/ }).click()
  await expect(heading).toHaveText('Packages & Bundles')
  await expect(cards).toHaveText(packages)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
})

async function expectAuto(page: Page, scheme: 'light' | 'dark') {
  const label = scheme === 'dark' ? 'Auto (Night)' : 'Auto (Light)'
  await expect(theme(page)).toHaveValue('auto')
  await expect(theme(page).locator('option:checked')).toHaveText(label)
  await expect(page.locator('label span').filter({ hasText: label })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
  await expect(page.locator('html')).toHaveCSS('color-scheme', scheme)
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
    .toBe(scheme === 'dark')
}

test('Auto starts in Light on light devices and follows changes in both directions', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ colorScheme: 'light' })
  await load(page)
  await expectAuto(page, 'light')
  const preview = page.locator('#products-grid-section .bg-linear-to-tr').first()
  const lightGradient = await preview.evaluate(el => getComputedStyle(el).backgroundImage)
  expect(lightGradient).toContain('linear-gradient')
  await page.screenshot({ path: 'layout-evidence/after/home-auto-light.png', animations: 'disabled' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expectAuto(page, 'dark')
  await expect(preview).not.toHaveCSS('background-image', lightGradient)
  await page.screenshot({ path: 'layout-evidence/after/home-auto-night.png', animations: 'disabled' })
  await theme(page).selectOption('night')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(theme(page)).toHaveValue('night')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await theme(page).selectOption('auto')
  await expectAuto(page, 'light')
  await expect(preview).toHaveCSS('background-image', lightGradient)
  await page.reload()
  await expectAuto(page, 'light')
})

test('Auto, persistence, live OS preferences and two-tab sync', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await load(page)
  const root = page.locator('html')
  await expectAuto(page, 'dark')
  const second = await context.newPage()
  await load(second)
  await page.emulateMedia({ colorScheme: 'light' })
  await expectAuto(page, 'light')
  await theme(page).selectOption('night')
  await expect(second.locator('html')).toHaveClass(/dark/)
  await expect(theme(second)).toHaveValue('night')
  await page.reload()
  await expect(theme(page)).toHaveValue('night')
  await theme(second).selectOption('light')
  await expect(theme(page)).toHaveValue('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(root).toHaveAttribute('data-theme', 'light')
  await second.evaluate(() => localStorage.removeItem('ezopy_theme'))
  await expectAuto(page, 'dark')
})

test('pre-paint theme applies with the React bundle blocked', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ezopy_theme', 'night'))
  await page.route('**/assets/*.js', route => route.abort())
  await page.goto('/')
  await expect(page.locator('#root')).toBeEmpty()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
})

test('theme falls back to memory when storage throws', async ({ page }) => {
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (key === 'ezopy_theme') throw new Error('Blocked')
      return read.call(this, key)
    }
    Storage.prototype.setItem = () => { throw new Error('Blocked') }
  })
  await load(page)
  await theme(page).selectOption('night')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await theme(page).selectOption('light')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('landscape menu scroll, backdrop, scroll restoration and desktop transition', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await load(page)
  await page.evaluate(() => scrollTo(0, 450))
  const button = (await menu(page).boundingBox())!
  await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2)
  const dialog = page.getByRole('dialog')
  await expect(page.locator('body')).toHaveCSS('position', 'fixed')
  const nav = dialog.getByRole('navigation')
  const close = dialog.getByLabel('Close navigation menu')
  const cta = dialog.getByText('Sign In / Create Account')
  const before = [await close.boundingBox(), await cta.boundingBox()]
  await nav.evaluate(el => el.scrollTo(0, el.scrollHeight))
  expect(await nav.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await expect(nav.getByText('Client Portal')).toBeInViewport()
  expect([await close.boundingBox(), await cta.boundingBox()]).toEqual(before)
  await page.mouse.click(770, 180)
  await expect(menu(page)).toBeFocused()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(450)
  await menu(page).click()
  await page.setViewportSize({ width: 1920, height: 1080 })
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await expect(fab(page)).toBeVisible()
  await expect(page.locator('body')).not.toHaveCSS('position', 'fixed')
})

test('navigation, browser history, search, account and cart', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await load(page)
  const dialog = page.getByRole('dialog')
  await menu(page).click()
  await dialog.getByText('Packages & Bundles').click()
  await expect(page).toHaveURL(/\/packages$/)
  await expect(dialog).toHaveCount(0)
  await menu(page).click()
  await page.goBack()
  await expect(dialog).toHaveCount(0)
  await menu(page).click()
  await dialog.getByRole('textbox').fill('CSE103')
  await dialog.getByRole('textbox').press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('#products-grid-section')).toContainText('CSE103')
  await menu(page).click()
  await dialog.getByText('Sign In / Create Account').click()
  await expect(dialog).toHaveCount(0)
  await page.getByLabel('Close authentication modal').click()
  await page.getByRole('button', { name: 'Cart', exact: true }).click()
  await expect(page.getByText('Your cart is empty')).toBeVisible()
})

test('helpline, language, footer contacts and legal actions', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await load(page)
  await page.getByLabel('Show helpline numbers').click()
  for (const number of ['01531329222', '01560024587']) {
    await expect(page.locator(`[href="tel:${number}"]`)).toBeInViewport({ ratio: 1 })
  }
  await page.getByLabel('Back to preferences').click()
  await expect(theme(page)).toBeInViewport({ ratio: 1 })
  await page.getByLabel('Language').selectOption('de')
  await expect(page.getByLabel('Language')).toHaveValue('de')
  await checkHeader(page)
  await page.getByLabel('Language').selectOption('en')
  const footer = page.locator('footer')
  await expect(footer).toContainText('Dedicated to Jannat Farhana Popy • Curated by Shah Abdul Mazid')
  await expect(footer).toContainText('EZOPY TECH MART provides premium AI and learning tools at the most affordable prices in Bangladesh.')
  await expect(footer.locator('a[href^="mailto:info@ezopymarttech.com"]')).toHaveCount(2)
  await expect(footer.locator('a[href^="tel:+880"]')).toHaveCount(2)
  await expect(footer.getByText('+8801531329222 (WhatsApp)')).toHaveAttribute('href', 'https://wa.me/8801531329222')
  await footer.getByText('Privacy Policy').click()
  await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible()
})

test('signed-in header and content-driven fallback without resizing the viewport', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ezopy_token', 'layout-test-fixture'))
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { full_name: 'Shah Example', role: 'CUSTOMER' } }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await load(page)
  await expect(page.locator('header')).toContainText('Shah')
  await checkHeader(page)
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(nav).toBeVisible()
  await page.screenshot({ path: 'layout-evidence/after/signed-in-night.png' })
  await nav.evaluate(el => { el.style.fontSize = '23px' })
  await expect(menu(page)).toBeVisible()
  await checkHeader(page)
  await page.locator('header nav').evaluate(el => { el.style.fontSize = '' })
  await expect(nav).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 720 })
  await checkHeader(page)
})

test.describe('touch browser emulation', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })

  test('safe insets leave full nav height and clear the bottom controls', async ({ page }) => {
    await load(page)
    await page.addStyleTag({ content: ':root { --safe-top: 32px; --safe-left: 20px; --safe-right: 20px; --safe-bottom: 34px; }' })
    await checkHeader(page)
    await expect(page.locator('header')).toHaveCSS('padding-top', '32px')
    const floating = (await fab(page).boundingBox())!
    expect(floating.x + floating.width).toBeLessThanOrEqual(390 - 20)
    expect(floating.y + floating.height).toBeLessThanOrEqual(844 - 34)
    await menu(page).tap()
    const dialog = page.getByRole('dialog')
    const button = (await dialog.getByText('Sign In / Create Account').boundingBox())!
    expect(button.y + button.height).toBeLessThanOrEqual(844 - 34)
    await expect(dialog.locator('.menu-panel')).toHaveCSS('animation-name', 'none')
    await dialog.getByLabel('Close navigation menu').tap()
    await expect(dialog).toHaveCount(0)
    await expect(fab(page)).toBeVisible()
  })
})

