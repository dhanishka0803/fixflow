import { expect, test } from '@playwright/test'
import {
  apiBase,
  createRepair,
  createUser,
  expectNoHorizontalOverflow,
  getAdminToken,
  trackConsoleErrors,
  uniqueEmail,
  testPassword,
} from './support'

test('technician searches and records a catalogue part in a completed repair', async ({ page, request }) => {
  const consoleErrors = trackConsoleErrors(page)
  const adminToken = await getAdminToken(request)
  const { user: technician } = await createUser(request, 'technician', uniqueEmail('tech'))
  const approval = await request.post(`${apiBase}/admin/technicians/${technician.id}/approve`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  })
  expect(approval.ok(), await approval.text()).toBeTruthy()

  const partNumber = `FF-${Date.now()}`
  const partResponse = await request.post(`${apiBase}/admin/parts`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: {
      name: 'Stage Five Drain Pump',
      part_number: partNumber,
      brand: 'FixFlow Test Brand',
      model: 'FF-500',
      appliance_category: 'washing_machine',
    },
  })
  expect(partResponse.ok(), await partResponse.text()).toBeTruthy()

  const customer = await createUser(request, 'customer', uniqueEmail('owner'))
  const repair = await createRepair(request, customer.token, technician.id)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(technician.email)
  await page.getByLabel('Password', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/technician$/)
  await expectNoHorizontalOverflow(page)

  await page.goto(`/technician/requests/${repair.id}`)
  await expect(page.getByRole('heading', { name: 'Customer request' })).toBeVisible()
  await page.getByRole('button', { name: 'Accept request' }).click()
  await page.getByRole('button', { name: 'Start repair' }).click()
  await page.getByLabel('Search by name, part number, brand, or model').fill(partNumber)
  await page.getByRole('button', { name: 'Search parts' }).click()
  await expect(page.getByText('Confirmed by catalogue data')).toBeVisible()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByLabel('Diagnosis *').fill('The drain pump was obstructed.')
  await page.getByLabel('Work performed *').fill('Replaced the catalogue-listed pump and tested the cycle.')
  await page.getByRole('button', { name: 'Save repair record and complete' }).click()
  await expect(page.locator('.repair-parts-list').getByText(partNumber)).toBeVisible()
  await expect(page.locator('.repair-parts-list').getByText('Confirmed by catalogue data')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  expect(consoleErrors).toEqual([])
})
