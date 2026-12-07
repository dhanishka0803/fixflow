import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const apiBase = process.env.E2E_API_URL || 'http://127.0.0.1:8001'
export const testPassword = 'StageFive-Test-Password-123!'

export function uniqueEmail(prefix: string) {
  return `stage5-${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`
}

export async function getAdminToken(request: APIRequestContext) {
  const email = process.env.E2E_ADMIN_EMAIL
  const password = process.env.E2E_ADMIN_PASSWORD
  if (!email || !password) throw new Error('Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD for browser tests.')
  const response = await request.post(`${apiBase}/auth/login`, { data: { email, password } })
  expect(response.ok(), await response.text()).toBeTruthy()
  return (await response.json()).access_token as string
}

export async function createUser(
  request: APIRequestContext,
  role: 'customer' | 'technician',
  email: string,
  area = 'Stage Five Area',
) {
  const registration = await request.post(`${apiBase}/auth/register`, {
    data: {
      name: `Stage Five ${role}`,
      email,
      password: testPassword,
      role,
      area: role === 'technician' ? area : undefined,
    },
  })
  expect(registration.ok(), await registration.text()).toBeTruthy()
  const login = await request.post(`${apiBase}/auth/login`, {
    data: { email, password: testPassword },
  })
  expect(login.ok(), await login.text()).toBeTruthy()
  return { user: await registration.json(), token: (await login.json()).access_token as string }
}

export async function createRepair(
  request: APIRequestContext,
  token: string,
  assignedTechnicianId?: number,
) {
  const response = await request.post(`${apiBase}/repairs`, {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      appliance_category: 'washing_machine',
      brand: 'FixFlow Test Brand',
      model: 'FF-500',
      symptom: 'not_draining',
      description: 'Water remains inside the test washing machine after the wash.',
      address: '5 Test Lane',
      area: 'Stage Five Area',
      ...(assignedTechnicianId ? { assigned_technician_id: String(assignedTechnicianId) } : {}),
    },
  })
  expect(response.ok(), await response.text()).toBeTruthy()
  return await response.json() as { id: number }
}

export async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => {
    const root = document.documentElement
    const offenders = [...document.body.querySelectorAll('*')]
      .map((element) => {
        const bounds = element.getBoundingClientRect()
        return {
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === 'string' ? element.className : '',
          right: Math.round(bounds.right),
          text: element.textContent?.trim().slice(0, 60),
        }
      })
      .filter((element) => element.right > root.clientWidth + 1)
      .slice(0, 5)
    return {
      viewportWidth: root.clientWidth,
      contentWidth: root.scrollWidth,
      offenders,
    }
  })
  expect(dimensions.contentWidth, JSON.stringify(dimensions.offenders)).toBeLessThanOrEqual(
    dimensions.viewportWidth,
  )
}

export function trackConsoleErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}
