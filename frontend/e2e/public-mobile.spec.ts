import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow, trackConsoleErrors } from './support'

test('homepage, authentication, technician registration, and not-found pages fit mobile', async ({ page }) => {
  const consoleErrors = trackConsoleErrors(page)
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto('/')
  await expect(page.getByRole('heading', {
    name: 'Washing machine not working? Find a nearby technician.',
  })).toBeVisible()
  await expectNoHorizontalOverflow(page)

  await page.goto('/login')
  await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible()
  await expectNoHorizontalOverflow(page)

  await page.goto('/register')
  await expect(page.getByRole('heading', { name: 'Create your account.' })).toBeVisible()
  await expectNoHorizontalOverflow(page)

  await page.goto('/register-technician')
  await expect(page.getByRole('heading', { name: /technician/i })).toBeVisible()
  await expectNoHorizontalOverflow(page)

  await page.goto('/stage-five-not-a-page')
  await expect(page.getByRole('heading', { name: /find that page/i })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  expect(consoleErrors).toEqual([])
})
