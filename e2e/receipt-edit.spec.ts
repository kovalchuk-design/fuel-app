import { expect, test } from '@playwright/test'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.sig`
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const OCT = { id: 'oct', date_from: '2026-09-25', date_to: '2026-10-25', label: 'жовтень', report_year: 2026, report_month: 10, status: 'draft' }

test('надходження: редагування відкриває форму зі значеннями й зберігає зміни', async ({ page }) => {
  let rc = { id: 'r', period_id: 'oct', fuel_type_id: 'dz', liters: 290, kg: 216, doc_ref: '381' }
  const patches: Record<string, unknown>[] = []
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: r.request().url().includes('/token') ? { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user } : user }))
  await page.route('**/rest/v1/fuel_types*', (r) => r.fulfill({ json: [{ id: 'dz', name: 'А-80 ДЗ', kind: 'fuel', category: 'petrol', sort: 2 }] }))
  await page.route('**/rest/v1/vehicles*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/vehicle_fuels*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/periods*', (r) => r.fulfill({ json: (r.request().headers().accept || '').includes('object') ? OCT : [OCT] }))
  await page.route('**/rest/v1/period_balances*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/period_vehicles*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/period_fuel_kg*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/waybills*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/supplier_receipts*', (r) => {
    if (r.request().method() === 'PATCH') { const b = JSON.parse(r.request().postData() || '{}') as Record<string, unknown>; patches.push(b); rc = { ...rc, ...b } as typeof rc; return r.fulfill({ json: [rc] }) }
    return r.fulfill({ json: [rc] })
  })
  await page.goto('/#/')
  await page.getByLabel('Пошта').fill('t@example.com'); await page.getByLabel('Пароль').fill('x')
  await page.getByRole('button', { name: 'Увійти' }).click()
  await page.goto('/#/period/oct/receipts')

  await page.getByRole('button', { name: 'Редагувати надходження' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Літри')).toHaveValue('290')
  await expect(dlg.getByLabel('№ роздавальної відомості')).toHaveValue('381')
  await dlg.getByLabel('Літри').fill('300')
  await dlg.getByRole('button', { name: 'Зберегти' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(patches).toEqual([{ fuel_type_id: 'dz', liters: 300, kg: 216, doc_ref: '381' }])
  await expect(page.getByRole('cell', { name: '300', exact: true }).first()).toBeVisible()
})
