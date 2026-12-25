import { describe, expect, it } from 'vitest'
import { materialRows, materialShortages, type MaterialMove, type MaterialReceipt } from './materials.ts'

const mats = [{ id: 'oil', kind: 'lubricant' as const, sort: 1, initial_l: 5, initial_kg: 4.5 }, { id: 'a95', kind: 'fuel' as const, sort: 0 }]
const periods = [{ id: 'oct', report_year: 2026, report_month: 10 }, { id: 'nov', report_year: 2026, report_month: 11 }]
const move = (period_id: string, m: Partial<MaterialMove> = {}): MaterialMove => ({ period_id, fuel_type_id: 'oil', used_l: 0, used_kg: null, ...m })
const rec = (period_id: string, liters: number, kg: number | null): MaterialReceipt => ({ period_id, fuel_type_id: 'oil', liters, kg })

describe('materialRows', () => {
  it('без руху: стартовий залишок, пальне не входить', () => {
    expect(materialRows(mats, periods, [], [], 'nov')).toMatchObject([{ fuelTypeId: 'oil', openL: 5, closeL: 5, openKg: 4.5, closeKg: 4.5 }])
  })
  it('залишок переходить на наступний місяць', () => {
    const moves = [move('oct', { used_l: 3, used_kg: 2.7 }), move('nov', { used_l: 2, used_kg: 1.8 })]
    const recs = [rec('oct', 6, 5.4), rec('oct', 4, 3.6)]
    expect(materialRows(mats, periods, moves, recs, 'oct')[0]).toMatchObject({ openL: 5, closeL: 12, closeKg: 10.8 })
    expect(materialRows(mats, periods, moves, recs, 'nov')[0]).toMatchObject({ openL: 12, openKg: 10.8, closeL: 10, closeKg: 9 })
  })
  it('літри рухались без кг: кг далі невідомі', () => {
    const rows = materialRows(mats, periods, [move('oct', { used_l: 1 })], [], 'nov')
    expect(rows[0]).toMatchObject({ openL: 4, openKg: null, closeKg: null })
  })
  it('нестача, коли витрачено більше, ніж є', () => {
    expect(materialShortages(materialRows(mats, periods, [move('oct', { used_l: 6 })], [], 'oct'))).toHaveLength(1)
  })
})
