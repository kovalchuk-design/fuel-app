import { round2 } from './balance.ts'
import type { Opening, VehicleFuelRow } from './types.ts'

export interface CarryMismatch { vehicleId: string; fuelTypeId: string; expected: number; actual: number; diff: number }

const key = (v: string, f: string) => `${v}|${f}`

/**
 * Перевірка перенесення: початковий залишок кожної пари «машина × пальне» має дорівнювати закриттю попереднього звіту
 * (початок + отримано − використано). Пара, якої немає з одного боку, вважається нулем.
 */
export function checkCarryOver(prevRows: VehicleFuelRow[], actual: Opening[]): CarryMismatch[] {
  const expected = new Map(prevRows.map((r) => [key(r.vehicleId, r.fuelTypeId), r.closing]))
  const now = new Map(actual.map((o) => [key(o.vehicleId, o.fuelTypeId), o.opening]))
  const out: CarryMismatch[] = []
  for (const k of new Set([...expected.keys(), ...now.keys()])) {
    const e = expected.get(k) ?? 0
    const a = now.get(k) ?? 0
    const diff = round2(a - e)
    if (diff !== 0) {
      const [vehicleId, fuelTypeId] = k.split('|')
      out.push({ vehicleId, fuelTypeId, expected: round2(e), actual: round2(a), diff })
    }
  }
  return out
}
