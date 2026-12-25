import { round2 } from './balance.ts'

export interface MaterialRef { id: string; kind: 'fuel' | 'lubricant'; sort: number; initial_l?: number; initial_kg?: number }
export interface MaterialMove { period_id: string; fuel_type_id: string; used_l: number; used_kg: number | null }
export interface MaterialReceipt { period_id: string; fuel_type_id: string; liters: number; kg: number | null }
export interface PeriodRef { id: string; report_year: number; report_month: number }
export interface MaterialRow {
  fuelTypeId: string
  openL: number; openKg: number | null
  receivedL: number; receivedKg: number | null
  usedL: number; usedKg: number | null
  closeL: number; closeKg: number | null
}

const index = (p: PeriodRef) => p.report_year * 12 + p.report_month

interface Month { receivedL: number; receivedKg: number | null; usedL: number; usedKg: number | null }

/** Рух за місяць: прибуло з надходжень, витрачено з обліку мастил. */
function month(pid: string, fuelTypeId: string, moves: MaterialMove[], receipts: MaterialReceipt[]): Month {
  const mine = (x: { period_id: string; fuel_type_id: string }) => x.period_id === pid && x.fuel_type_id === fuelTypeId
  const recs = receipts.filter(mine)
  const move = moves.find(mine)
  return {
    receivedL: round2(recs.reduce((a, r) => a + r.liters, 0)),
    // Якщо хоч одне надходження без кг, сума в кг невідома.
    receivedKg: !recs.length || recs.some((r) => r.kg == null) ? null : round2(recs.reduce((a, r) => a + (r.kg ?? 0), 0)),
    usedL: move?.used_l ?? 0, usedKg: move?.used_kg ?? null,
  }
}

/** Кг після місяця: невідомо, якщо був рух у літрах, а його кг не введено. */
function kgAfter(open: number | null, m: Month): number | null {
  if (open == null) return null
  if ((m.receivedL && m.receivedKg == null) || (m.usedL && m.usedKg == null)) return null
  return round2(open + (m.receivedKg ?? 0) - (m.usedKg ?? 0))
}

/** Залишки мастил і рідин за звіт: стартовий залишок + рух попередніх звітів, далі рух поточного. */
export function materialRows(materials: MaterialRef[], periods: PeriodRef[], moves: MaterialMove[], receipts: MaterialReceipt[], periodId: string): MaterialRow[] {
  const cur = periods.find((p) => p.id === periodId)
  if (!cur) return []
  const earlier = periods.filter((p) => index(p) < index(cur)).sort((a, b) => index(a) - index(b))
  return materials.filter((m) => m.kind === 'lubricant').sort((a, b) => a.sort - b.sort).map((mat) => {
    let openL = mat.initial_l ?? 0
    let openKg: number | null = mat.initial_kg ?? 0
    for (const p of earlier) {
      const m = month(p.id, mat.id, moves, receipts)
      openL = round2(openL + m.receivedL - m.usedL)
      openKg = kgAfter(openKg, m)
    }
    const m = month(periodId, mat.id, moves, receipts)
    return { fuelTypeId: mat.id, openL, openKg, ...m, closeL: round2(openL + m.receivedL - m.usedL), closeKg: kgAfter(openKg, m) }
  })
}

/** Рядки, де витрачено більше, ніж було. */
export const materialShortages = (rows: MaterialRow[]) => rows.filter((r) => r.closeL < 0 || (r.closeKg ?? 0) < 0)
