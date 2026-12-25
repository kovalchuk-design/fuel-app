import { describe, expect, it } from 'vitest'
import { refsForPeriod } from './fuels.ts'

const refs = {
  fuels: [{ id: 'old' }, { id: 'new', since_year: 2026, since_month: 11 }],
  vehicleFuels: [{ fuel_type_id: 'old' }, { fuel_type_id: 'new' }],
}
const ids = (year: number, month: number) => {
  const r = refsForPeriod(refs, year, month)
  return [r.fuels.map((f) => f.id), r.vehicleFuels.map((v) => v.fuel_type_id)]
}

describe('refsForPeriod', () => {
  it('до місяця додавання нового виду немає', () => expect(ids(2026, 10)).toEqual([['old'], ['old']]))
  it('з місяця додавання й далі є', () => {
    expect(ids(2026, 11)).toEqual([['old', 'new'], ['old', 'new']])
    expect(ids(2027, 1)).toEqual([['old', 'new'], ['old', 'new']])
  })
})
