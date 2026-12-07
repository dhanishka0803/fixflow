import { expect, test } from '@playwright/test'
import {
  apiBase,
  createRepair,
  createUser,
  expectNoHorizontalOverflow,
  trackConsoleErrors,
  uniqueEmail,
} from './support'

test('admin reviews technicians, lists requests, deactivates users, and edits catalogue parts', async ({
  page,
  request,
}) => {
  const consoleErrors = trackConsoleErrors(page)
  const customer = await createUser(request, 'customer', uniqueEmail('admin-customer'))
  const pendingTech = await createUser(request, 'technician', uniqueEmail('pending-tech'))
  const repair = await createRepair(request, customer.token)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(process.env.E2E_ADMIN_EMAIL || '')
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD || '')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: 'Pending technicians' })).toBeVisible()
  const pendingCard = page.locator('.admin-item').filter({ hasText: pendingTech.user.email })
  await pendingCard.getByRole('button', { name: 'Approve' }).click()
  await expect(pendingCard).toHaveCount(0)

  const repairCard = page.locator('.admin-repair-item').filter({ hasText: `REQUEST #${repair.id}` })
  await expect(repairCard).toBeVisible()
  const customerCard = page.locator('.admin-managed-user').filter({ hasText: customer.user.email })
  page.once('dialog', (dialog) => dialog.accept())
  await customerCard.getByRole('button', { name: 'Deactivate' }).click()
  await expect(customerCard.getByText('Deactivated')).toBeVisible()

  await page.getByLabel('Part name').fill('Stage Five Catalogue Part')
  const partNumber = `ADMIN-${Date.now()}`
  await page.getByLabel('Part number').fill(partNumber)
  await page.getByLabel('Appliance brand').fill('FixFlow Test Brand')
  await page.getByLabel('Appliance model').fill('FF-500')
  await page.getByRole('button', { name: 'Add part' }).click()
  const partCard = page.locator('.admin-item').filter({ hasText: partNumber })
  await expect(partCard).toBeVisible()
  await partCard.getByRole('button', { name: 'Edit part' }).click()
  await page.getByLabel('Part name').fill('Stage Five Catalogue Part Updated')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(partCard.getByRole('heading', { name: 'Stage Five Catalogue Part Updated' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  expect(consoleErrors).toEqual([])

  const deactivateCheck = await request.get(`${apiBase}/auth/me`, {
    headers: { Authorization: `Bearer ${customer.token}` },
  })
  expect(deactivateCheck.status()).toBe(401)
})
