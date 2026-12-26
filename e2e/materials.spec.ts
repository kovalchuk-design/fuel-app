import { expect, test } from '@playwright/test'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.sig`
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const NOV = { id: 'nov', date_from: '2026-10-25', date_to: '2026-11-25', label: null, report_year: 2026, report_month: 11, status: 'draft' }

test('мастила: нова позиція додається в надходженнях, витрата зменшує залишок', async ({ page }) => {
  const fuels: Record<string, unknown>[] = [{ id: 'oil', name: 'Олива РЖ', kind: 'lubricant', category: 'lubricant', sort: 1, initial_l: 5, initial_kg: 4.5 }]
  const moves: Record<string, unknown>[] = []
  const calls: Record<string, unknown>[] = []
  const receipts: Record<string, unknown>[] = []
  const body = (s: string | null) => JSON.parse(s || '{}') as Record<string, unknown>
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: r.request().url().includes('/token') ? { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user } : user }))
  await page.route('**/rest/v1/**', (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/fuel_types*', (r) => r.fulfill({ json: fuels }))
  await page.route('**/rest/v1/periods*', (r) => r.fulfill({ json: (r.request().headers().accept || '').includes('object') ? NOV : [NOV] }))
  await page.route('**/rest/v1/supplier_receipts*', (r) => r.fulfill({ json: receipts }))
  await page.route('**/rest/v1/period_materials*', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: moves })
    const b = body(r.request().postData())
    calls.push(b)
    moves.push({ used_l: 0, used_kg: null, ...b })
    return r.fulfill({ json: moves })
  })
  await page.route('**/rest/v1/rpc/add_material', (r) => {
    calls.push(body(r.request().postData()))
    fuels.push({ id: 'new', name: 'Літол-24', kind: 'lubricant', category: 'lubricant', sort: 2, since_year: 2026, since_month: 11 })
    receipts.push({ id: 'r1', period_id: 'nov', fuel_type_id: 'new', liters: 10, kg: 9, doc_ref: null })
    return r.fulfill({ json: 'new' })
  })
  await page.goto('/#/')
  await page.getByLabel('Пошта').fill('t@example.com'); await page.getByLabel('Пароль').fill('x')
  await page.getByRole('button', { name: 'Увійти' }).click()
  await page.goto('/#/period/nov/receipts')

  await page.getByRole('button', { name: '+ Нове мастило чи рідина' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Назва').fill('Літол-24')
  await dlg.getByLabel(/Перший об'єм/).fill('10')
  await dlg.getByLabel('кг').fill('9')
  await dlg.getByRole('button', { name: 'Додати' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('cell', { name: 'Літол-24' })).toBeVisible()
  // Мастило є в тому ж списку, що й пальне.
  await expect(page.getByLabel('Пальне або мастило').locator('option', { hasText: 'Олива РЖ' })).toHaveCount(1)

  await page.getByRole('link', { name: /Мастила й рідини/ }).click()
  await expect(page.getByRole('row', { name: /Літол-24/ }).getByRole('cell', { name: '10', exact: true }).first()).toBeVisible()
  await page.getByLabel('Олива РЖ: витрачено без листів, л').fill('2')
  await page.getByLabel('Олива РЖ: витрачено без листів, л').blur()
  await expect(page.getByRole('row', { name: /Олива РЖ/ }).getByRole('cell', { name: '3', exact: true })).toBeVisible()
  expect(calls).toEqual([
    { p_name: 'Літол-24', p_period_id: 'nov', p_liters: 10, p_kg: 9, p_doc_ref: null },
    { period_id: 'nov', fuel_type_id: 'oil', used_l: 2 },
  ])
})
