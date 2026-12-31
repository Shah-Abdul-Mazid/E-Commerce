import { expect, test, type Page, type Route } from '@playwright/test'

const customer = { id: 'example', full_name: 'Test Customer', email: 'customer@example.test', role: 'CUSTOMER' }

test.beforeEach(async ({ page }) => {
  // Test only frontend behavior, including error paths. Never reach a payment or account service.
  await page.route('https://fonts.**/*', route => route.abort())
  await page.route('**/api/**', route => route.fulfill({ json: [] }))
})

async function signedIn(page: Page) {
  await page.addInitScript(() => localStorage.setItem('ezopy_token', 'test-session'))
}

test('sign-in reports the API error and accepts a subsequent successful response', async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: customer }))
  await page.route('**/api/v1/auth/login', route => route.fulfill({
    json: { user: customer, access_token: 'test-session' },
  }))
  await page.route('**/api/v1/auth/login', route => route.fulfill({
    status: 401, json: { detail: 'Login failed for this account' },
  }), { times: 1 })

  await page.goto('/auth')
  await page.getByPlaceholder('you@domain.com').fill(customer.email)
  await page.locator('input[type="password"]').fill('fixture-only')
  const submit = page.getByRole('button', { name: 'Sign In', exact: true })
  await submit.click()
  await expect(page.getByText('Login failed for this account')).toBeVisible()
  await submit.click()
  await expect(page).toHaveURL(/\/packages$/)
  await expect(page.locator('header')).toContainText('Logout')
})

test('a delayed profile fills checkout and preserves a missing phone field', async ({ page }) => {
  await signedIn(page)
  let deliverProfile!: (route: Route) => void
  const pendingProfile = new Promise<Route>(resolve => { deliverProfile = resolve })
  await page.route('**/api/v1/auth/me', deliverProfile)
  await page.goto('/packages?package=pkg-standard')
  await expect(page.getByText('Secure Checkout', { exact: true })).toBeVisible()
  const phone = page.locator('label:text-is("Mobile") + input')
  await phone.fill('01700000000')
  await (await pendingProfile).fulfill({ json: customer })
  await expect(page.locator('input[readonly]').first()).toHaveValue(customer.full_name)
  await expect(page.locator('input[type="email"]')).toHaveValue(customer.email)
  await expect(phone).toHaveValue('01700000000')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByText('Secure Checkout', { exact: true })).toHaveCount(0)
})

test('dashboard receives a late product list without resetting filters or repeating requests', async ({ page }) => {
  await signedIn(page)
  let profileRequests = 0
  await page.route('**/api/v1/auth/me', route => {
    profileRequests++
    return route.fulfill({ json: { ...customer, role: 'ADMIN' } })
  })
  let deliverProducts!: (route: Route) => void
  const pendingProducts = new Promise<Route>(resolve => { deliverProducts = resolve })
  await page.route('**/api/v1/products', deliverProducts)
  await page.goto('/admin')
  await page.getByRole('button', { name: /Manage Products & Prices/ }).click()
  const filter = page.getByPlaceholder('Search products by title, code or badge...')
  await filter.fill('Fixture')
  await (await pendingProducts).fulfill({ json: [{
    id: 'sample', title: 'Fixture tool', product_type: 'SINGLE_TOOL', price_bdt: 1, features: [], is_active: true,
  }] })
  await expect(page.getByText('Fixture tool', { exact: true })).toBeVisible()
  await expect(filter).toHaveValue('Fixture')
  expect(profileRequests).toBe(1)
})

test('payment cancellation is consumed once and the URL is cleaned up', async ({ page }) => {
  await page.goto('/packages?payment=cancel')
  await expect(page.getByText('Stripe Checkout was cancelled.', { exact: false })).toBeVisible()
  await expect(page).toHaveURL(/\/packages$/)
  await page.reload()
  await expect(page.locator('header')).toBeVisible()
  await expect(page.getByText('Stripe Checkout was cancelled.', { exact: false })).toHaveCount(0)
})
