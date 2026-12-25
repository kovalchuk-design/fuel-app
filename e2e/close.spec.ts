import { expect, test } from '@playwright/test'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.sig`
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }

test('закриття місяця: звіт стає лише для читання, відкрити знову повертає редагування', async ({ page }) => {
  let status: 'draft' | 'closed' = 'draft'
  const period = () => ({ id: 'oct', date_from: '2026-09-25', date_to: '2026-10-25', label: 'жовтень', report_year: 2026, report_month: 10, status })
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: r.request().url().includes('/token') ? { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user } : user }))
  await page.route('**/rest/v1/fuel_types*', (r) => r.fulfill({ json: [{ id: 'dz', name: 'А-80 ДЗ', kind: 'fuel', category: 'petrol', sort: 2 }] }))
  await page.route('**/rest/v1/vehicles*', (r) => r.fulfill({ json: [{ id: 'zil', seq: 3, name: 'ЗІЛ ММЗ', vehicle_type: 'грузовий', military_number: '40-81 Т9', unit: 'ВМЗ', is_generator: false, fuel_class: 'petrol', report_group: 'a80' }] }))
  await page.route('**/rest/v1/vehicle_fuels*', (r) => r.fulfill({ json: [{ vehicle_id: 'zil', fuel_type_id: 'dz', position: 1 }] }))
  await page.route('**/rest/v1/periods*', (r) => {
    if (r.request().method() === 'PATCH') { status = (JSON.parse(r.request().postData() || '{}') as { status: 'draft' | 'closed' }).status; return r.fulfill({ json: [period()] }) }
    return r.fulfill({ json: (r.request().headers().accept || '').includes('object') ? period() : [period()] })
  })
  await page.route('**/rest/v1/period_balances*', (r) => r.fulfill({ json: [{ period_id: 'oct', vehicle_id: 'zil', fuel_type_id: 'dz', opening: 151, measured_closing: null }] }))
  await page.route('**/rest/v1/waybills*', (r) => r.fulfill({ json: [{ id: 'w', period_id: 'oct', vehicle_id: 'zil', fuel_type_id: 'dz', number: '520', liters_received: 290, liters_used: 326, odometer_start: null, odometer_end: null }] }))
  await page.route('**/rest/v1/supplier_receipts*', (r) => r.fulfill({ json: [{ id: 'r', period_id: 'oct', fuel_type_id: 'dz', liters: 290, kg: 216, doc_ref: null }] }))
  await page.route('**/rest/v1/period_vehicles*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/period_fuel_kg*', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/document_settings*', (r) => r.fulfill({ json: { unit_code: 'А1446', supplier_unit_code: 'А4240', explanation: '', signatories: {} } }))
  await page.route('**/rest/v1/period_materials*', (r) => r.fulfill({ json: [] }))
  await page.goto('/#/')
  await page.getByLabel('Пошта').fill('t@example.com'); await page.getByLabel('Пароль').fill('x')
  await page.getByRole('button', { name: 'Увійти' }).click()
  await page.goto('/#/period/oct/balances')
  await expect(page.getByLabel(/Залишок: ЗІЛ ММЗ/)).toBeEnabled()

  await page.goto('/#/period/oct/reconcile')
  await page.getByRole('button', { name: 'Закрити місяць' }).click()
  await page.getByRole('button', { name: 'Закрити', exact: true }).click()
  await expect(page.getByText('Місяць закрито.')).toBeVisible()
  await page.getByRole('navigation', { name: 'Кроки періоду' }).getByRole('link', { name: /Залишки на початок/ }).click()
  await expect(page.getByLabel(/Залишок: ЗІЛ ММЗ/)).toBeDisabled()

  await page.getByRole('navigation', { name: 'Кроки періоду' }).getByRole('link', { name: /Звірка і документи/ }).click()
  await page.getByRole('button', { name: 'Відкрити знову' }).click()
  await page.getByRole('button', { name: 'Відкрити', exact: true }).click()
  await expect(page.getByText('Місяць закрито.')).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Кроки періоду' }).getByRole('link', { name: /Залишки на початок/ }).click()
  await expect(page.getByLabel(/Залишок: ЗІЛ ММЗ/)).toBeEnabled()
})
