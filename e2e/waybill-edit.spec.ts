import { expect, test } from '@playwright/test'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.sig`
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const OCT = { id: 'oct', date_from: '2026-09-25', date_to: '2026-10-25', label: 'жовтень', report_year: 2026, report_month: 10, status: 'draft' }

test('шляховий лист: редагування відкриває ту саму форму з поточними значеннями й зберігає зміни', async ({ page }) => {
  let wb = { id: 'w', period_id: 'oct', vehicle_id: 'zil', fuel_type_id: 'dz', number: '520', liters_received: 290, liters_used: 326, odometer_start: 100, odometer_end: 200 }
  const patches: Record<string, unknown>[] = []
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: r.request().url().includes('/token') ? { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user } : user }))
  await page.route('**/rest/v1/fuel_types*', (r) => r.fulfill({ json: [{ id: 'dz', name: 'А-80 ДЗ', kind: 'fuel', category: 'petrol', sort: 2 }] }))
  await page.route('**/rest/v1/vehicles*', (r) => r.fulfill({ json: [{ id: 'zil', seq: 3, name: 'ЗІЛ ММЗ', vehicle_type: 'грузовий', military_number: '40-81 Т9', unit: 'ВМЗ', is_generator: false, fuel_class: 'petrol', report_group: 'a80' }] }))
  await page.route('**/rest/v1/vehicle_fuels*', (r) => r.fulfill({ json: [{ vehicle_id: 'zil', fuel_type_id: 'dz', position: 1 }] }))
  await page.route('**/rest/v1/periods*', (r) => r.fulfill({ json: (r.request().headers().accept || '').includes('object') ? OCT : [OCT] }))
  await page.route('**/rest/v1/period_balances*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/period_vehicles*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/period_fuel_kg*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/supplier_receipts*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/waybills*', (r) => {
    if (r.request().method() === 'PATCH') { const b = JSON.parse(r.request().postData() || '{}') as Record<string, unknown>; patches.push(b); wb = { ...wb, ...b } as typeof wb; return r.fulfill({ json: [wb] }) }
    return r.fulfill({ json: [wb] })
  })
  await page.goto('/#/')
  await page.getByLabel('Пошта').fill('t@example.com'); await page.getByLabel('Пароль').fill('x')
  await page.getByRole('button', { name: 'Увійти' }).click()
  await page.goto('/#/period/oct/waybills')

  await page.getByRole('button', { name: 'Редагувати лист' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Використано, л')).toHaveValue('326')
  await expect(dlg.getByLabel('№ шляхового листа')).toHaveValue('520')
  await expect(dlg.getByLabel('Спідометр: початок, км')).toHaveValue('100')   // не перезаписується автопідстановкою
  await dlg.getByLabel('Використано, л').fill('300')
  await dlg.getByRole('button', { name: 'Зберегти' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(patches).toEqual([{ vehicle_id: 'zil', fuel_type_id: 'dz', number: '520', liters_used: 300, liters_received: 290, odometer_start: 100, odometer_end: 200 }])
  await expect(page.getByRole('cell', { name: '300', exact: true })).toBeVisible()
})
