import { describe, expect, it } from 'vitest'
import { buildVehicleFuelRows } from './period.ts'
import { checkCarryOver } from './carry.ts'

// Жовтень, IVECO C-50, ДП-Л В0: початок 132, отримано 227, використано 276 → закриття 83.
const prev = buildVehicleFuelRows(
  [{ vehicleId: 'iveco', fuelTypeId: 'v0', opening: 132 }, { vehicleId: 'iveco', fuelTypeId: 'v5', opening: 0 }],
  [
    { vehicleId: 'iveco', fuelTypeId: 'v0', litersReceived: 227, litersUsed: 276 },
    { vehicleId: 'iveco', fuelTypeId: 'v5', litersReceived: 35, litersUsed: 35 },
  ],
)

describe('перевірка перенесення залишків', () => {
  it('збігається із закриттям: розбіжностей немає', () => {
    expect(checkCarryOver(prev, [{ vehicleId: 'iveco', fuelTypeId: 'v0', opening: 83 }, { vehicleId: 'iveco', fuelTypeId: 'v5', opening: 0 }])).toEqual([])
  })
  it('реальний випадок: у листопаді 132 замість 83 (різниця +49)', () => {
    const m = checkCarryOver(prev, [{ vehicleId: 'iveco', fuelTypeId: 'v0', opening: 132 }, { vehicleId: 'iveco', fuelTypeId: 'v5', opening: 0 }])
    expect(m).toEqual([{ vehicleId: 'iveco', fuelTypeId: 'v0', expected: 83, actual: 132, diff: 49 }])
  })
  it('пара без запису в новому звіті = 0, тож розбіжність, якщо очікується ненульове', () => {
    const m = checkCarryOver(prev, [{ vehicleId: 'iveco', fuelTypeId: 'v5', opening: 0 }])
    expect(m).toEqual([{ vehicleId: 'iveco', fuelTypeId: 'v0', expected: 83, actual: 0, diff: -83 }])
  })
  it('нова пара з ненульовим початком, якої не було в попередньому звіті — розбіжність', () => {
    const m = checkCarryOver(prev, [{ vehicleId: 'iveco', fuelTypeId: 'v0', opening: 83 }, { vehicleId: 'iveco', fuelTypeId: 'dz', opening: 10 }])
    expect(m).toEqual([{ vehicleId: 'iveco', fuelTypeId: 'dz', expected: 0, actual: 10, diff: 10 }])
  })
  it('нульові рядки з обох боків не дають розбіжностей; дробові літри без похибки', () => {
    const p = buildVehicleFuelRows([{ vehicleId: 'g', fuelTypeId: 'e', opening: 113.5 }], [{ vehicleId: 'g', fuelTypeId: 'e', litersReceived: 0.1, litersUsed: 0.2 }])
    expect(checkCarryOver(p, [{ vehicleId: 'g', fuelTypeId: 'e', opening: 113.4 }, { vehicleId: 'x', fuelTypeId: 'y', opening: 0 }])).toEqual([])
  })
})
