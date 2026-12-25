import { expect, test } from '@playwright/test'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.sig`
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const period = (id: string, month: number) => ({ id, date_from: `2026-${month - 1}-25`, date_to: `2026-${month}-25`, label: null, report_year: 2026, report_month: month, status: 'draft' })

test('новий вид пального: додається з першим об\'ємом і видно лише з його місяця', async ({ page }) => {
  const fuels: Record<string, unknown>[] = [{ id: 'dz', name: 'А-80 ДЗ', kind: 'fuel', category: 'petrol', sort: 2 }]
  const receipts: Record<string, unknown>[] = []
  const calls: Record<string, unknown>[] = []
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: r.request().url().includes('/token') ? { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user } : user }))
  await page.route('**/rest/v1/**', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/fuel_types*', (r) => r.fulfill({ json: fuels }))
  await page.route('**/rest/v1/periods*', (r) => {
    const p = r.request().url().includes('id=eq.sep') ? period('sep', 10) : period('nov', 11)
    return r.fulfill({ json: (r.request().headers().accept || '').includes('object') ? p : [p] })
  })
  await page.route('**/rest/v1/supplier_receipts*', (r) => r.fulfill({ json: r.request().url().includes('nov') ? receipts : [] }))
  await page.route('**/rest/v1/rpc/add_fuel_type', (r) => {
    calls.push(JSON.parse(r.request().postData() || '{}') as Record<string, unknown>)
    fuels.push({ id: 'new', name: 'А-98', kind: 'fuel', category: 'petrol', sort: 3, since_year: 2026, since_month: 11 })
    receipts.push({ id: 'r1', period_id: 'nov', fuel_type_id: 'new', liters: 200, kg: null, doc_ref: null })
    return r.fulfill({ json: 'new' })
  })
  await page.goto('/#/')
  await page.getByLabel('Пошта').fill('t@example.com'); await page.getByLabel('Пароль').fill('x')
  await page.getByRole('button', { name: 'Увійти' }).click()
  await page.goto('/#/period/nov/receipts')

  await page.getByRole('button', { name: '+ Новий вид пального' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Назва').fill('А-98')
  await dlg.getByLabel('Тип').selectOption('petrol')
  await dlg.getByLabel(/Перший об'єм/).fill('200')
  await dlg.getByRole('button', { name: 'Додати пальне' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(calls).toEqual([{ p_name: 'А-98', p_category: 'petrol', p_period_id: 'nov', p_liters: 200, p_kg: null, p_doc_ref: null }])
  await expect(page.getByRole('cell', { name: 'А-98' })).toBeVisible()
  await expect(page.getByLabel('Пальне або мастило').locator('option', { hasText: 'А-98' })).toHaveCount(1)

  // У ранішому звіті нового виду немає.
  await page.goto('/#/period/sep/receipts')
  await expect(page.getByText('жовтень', { exact: false }).first()).toBeVisible()
  await expect(page.getByLabel('Пальне або мастило').locator('option', { hasText: 'А-80 ДЗ' })).toHaveCount(1)
  await expect(page.getByLabel('Пальне або мастило').locator('option', { hasText: 'А-98' })).toHaveCount(0)
})
