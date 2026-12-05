import { expect, test, type Page } from '@playwright/test'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.sig`
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }

const OCT = { id: 'oct', date_from: '2026-09-25', date_to: '2026-10-25', label: 'жовтень', report_year: 2026, report_month: 10, status: 'draft' }
const NOV = { id: 'nov', date_from: '2026-10-25', date_to: '2026-11-25', label: 'листопад', report_year: 2026, report_month: 11, status: 'draft' }
const fuels = [
  { id: 'v5', name: 'ДП-Л Євро 5 В5', kind: 'fuel', category: 'diesel', sort: 6 },
  { id: 'v0', name: 'ДП-Л Євро 5 В0', kind: 'fuel', category: 'diesel', sort: 7 },
]
const vehicles = [{ id: 'iv', seq: 16, name: 'IVECO C-50', vehicle_type: 'санітарна', military_number: '50-14 Т9', unit: 'ВМЗ', is_generator: false, fuel_class: 'diesel', report_group: 'diesel' }]
const vf = [{ vehicle_id: 'iv', fuel_type_id: 'v0', position: 1 }, { vehicle_id: 'iv', fuel_type_id: 'v5', position: 2 }]

async function setup(page: Page, novOpening: number) {
  // стан «бази» в пам'яті: жовтень закривається на 83 (132 + 227 − 276), у листопаді спершу novOpening
  const balances: Record<string, { period_id: string; vehicle_id: string; fuel_type_id: string; opening: number; measured_closing: null }[]> = {
    oct: [{ period_id: 'oct', vehicle_id: 'iv', fuel_type_id: 'v0', opening: 132, measured_closing: null }, { period_id: 'oct', vehicle_id: 'iv', fuel_type_id: 'v5', opening: 0, measured_closing: null }],
    nov: [{ period_id: 'nov', vehicle_id: 'iv', fuel_type_id: 'v0', opening: novOpening, measured_closing: null }, { period_id: 'nov', vehicle_id: 'iv', fuel_type_id: 'v5', opening: 0, measured_closing: null }],
  }
  const waybills = [
    { id: 'w1', period_id: 'oct', vehicle_id: 'iv', fuel_type_id: 'v0', number: '521', liters_received: 227, liters_used: 276, odometer_start: null, odometer_end: null },
  ]
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: r.request().url().includes('/token') ? { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user } : user }))
  await page.route('**/rest/v1/fuel_types*', (r) => r.fulfill({ json: fuels }))
  await page.route('**/rest/v1/vehicles*', (r) => r.fulfill({ json: vehicles }))
  await page.route('**/rest/v1/vehicle_fuels*', (r) => r.fulfill({ json: vf }))
  await page.route('**/rest/v1/periods*', (r) => {
    const url = r.request().url()
    if ((r.request().headers().accept || '').includes('object')) return r.fulfill({ json: url.includes('id=eq.oct') ? OCT : NOV })
    return r.fulfill({ json: url.includes('date_from=lt') ? [OCT] : [NOV, OCT] })
  })
  await page.route('**/rest/v1/waybills*', (r) => r.fulfill({ json: waybills.filter((w) => r.request().url().includes(`period_id=eq.${w.period_id}`)) }))
  for (const t of ['supplier_receipts', 'period_vehicles', 'period_fuel_kg']) await page.route(`**/rest/v1/${t}*`, (r) => r.fulfill({ json: [] }))
  await page.route('**/rest/v1/period_balances*', (r) => {
    const m = r.request().method()
    if (m === 'GET') {
      const pid = /period_id=eq\.(\w+)/.exec(r.request().url())?.[1] ?? 'nov'
      return r.fulfill({ json: balances[pid] })
    }
    const body = JSON.parse(r.request().postData() || '[]') as { period_id: string; vehicle_id: string; fuel_type_id: string; opening: number }[]
    for (const row of Array.isArray(body) ? body : [body]) {
      const cur = balances[row.period_id].find((b) => b.fuel_type_id === row.fuel_type_id)
      if (cur) cur.opening = row.opening
    }
    return r.fulfill({ json: [] })
  })
  await page.goto('/#/')
  await page.getByLabel('Пошта').fill('t@example.com'); await page.getByLabel('Пароль').fill('x')
  await page.getByRole('button', { name: 'Увійти' }).click()
}

test('розбіжність початку із закриттям: підсвічується, «Підставити» виправляє (132 → 83)', async ({ page }) => {
  await setup(page, 132)
  await page.goto('/#/period/nov/balances')
  await expect(page.getByRole('alert')).toContainText('Початок не збігається із закриттям (жовтень): 1 пара')
  // позначка на кроці та в рядку
  await expect(page.getByRole('navigation', { name: 'Кроки періоду' })).toContainText('⚠ 1')
  await expect(page.getByText(/очікується/)).toContainText('83')
  await page.getByRole('button', { name: 'Підставити', exact: true }).click()
  await expect(page.getByText('Початок збігається із закриттям попереднього звіту (жовтень).')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Кроки періоду' })).not.toContainText('⚠')
})

test('правильний початок: розбіжностей немає', async ({ page }) => {
  await setup(page, 83)
  await page.goto('/#/period/nov/balances')
  await expect(page.getByText('Початок збігається із закриттям попереднього звіту (жовтень).')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
