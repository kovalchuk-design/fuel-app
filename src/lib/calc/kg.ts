import { round2 } from './balance.ts'

export interface FuelKgInput {
  open: number | null
  received: number | null
  usedWaybills: number | null
  usedAggregates: number | null
  /** Був рух пального в літрах за період (прибуло або використано). */
  moved: boolean
}

/**
 * Залишок у кілограмах на кінець періоду (облік кг ведеться окремо від літрів):
 * - без руху: дорівнює початку;
 * - з рухом: початок + прибуло − витрата (по листах + по агрегатах); якщо витрату в кг не введено, залишок невідомий.
 */
export function fuelKgClosing(k: FuelKgInput): number | null {
  if (k.open == null) return null
  if (!k.moved) return round2(k.open)
  if (k.usedWaybills == null && k.usedAggregates == null) return null
  return round2(k.open + (k.received ?? 0) - (k.usedWaybills ?? 0) - (k.usedAggregates ?? 0))
}

/** Усього витрата в кг (null, якщо нічого не введено). */
export function fuelKgUsed(k: Pick<FuelKgInput, 'usedWaybills' | 'usedAggregates'>): number | null {
  if (k.usedWaybills == null && k.usedAggregates == null) return null
  return round2((k.usedWaybills ?? 0) + (k.usedAggregates ?? 0))
}
