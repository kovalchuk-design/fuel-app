import { round2 } from './balance.ts'

export interface MaterialRef { id: string; kind: 'fuel' | 'lubricant'; sort: number; initial_l?: number; initial_kg?: number }
export interface MaterialMove {
  period_id: string; fuel_type_id: string
  received_l: number; received_kg: number | null; used_l: number; used_kg: number | null
}
export interface PeriodRef { id: string; report_year: number; report_month: number }
export interface MaterialRow {
  fuelTypeId: string
  openL: number; openKg: number | null
  receivedL: number; receivedKg: number | null
  usedL: number; usedKg: number | null
  closeL: number; closeKg: number | null
}

const index = (p: PeriodRef) => p.report_year * 12 + p.report_month

/** Кг після місяця: невідомо, якщо був рух у літрах, а його кг не введено. */
function kgAfter(open: number | null, m: MaterialMove | undefined): number | null {
  if (open == null || !m) return open
  if ((m.received_l && m.received_kg == null) || (m.used_l && m.used_kg == null)) return null
  return round2(open + (m.received_kg ?? 0) - (m.used_kg ?? 0))
}

/** Залишки мастил і рідин за звіт: стартовий залишок + рух попередніх звітів, далі рух поточного. */
export function materialRows(materials: MaterialRef[], periods: PeriodRef[], moves: MaterialMove[], periodId: string): MaterialRow[] {
  const cur = periods.find((p) => p.id === periodId)
  if (!cur) return []
  const earlier = periods.filter((p) => index(p) < index(cur)).sort((a, b) => index(a) - index(b))
  return materials.filter((m) => m.kind === 'lubricant').sort((a, b) => a.sort - b.sort).map((mat) => {
    const move = (pid: string) => moves.find((x) => x.period_id === pid && x.fuel_type_id === mat.id)
    let openL = mat.initial_l ?? 0
    let openKg: number | null = mat.initial_kg ?? 0
    for (const p of earlier) {
      const m = move(p.id)
      openL = round2(openL + (m?.received_l ?? 0) - (m?.used_l ?? 0))
      openKg = kgAfter(openKg, m)
    }
    const m = move(periodId)
    return {
      fuelTypeId: mat.id, openL, openKg,
      receivedL: m?.received_l ?? 0, receivedKg: m?.received_kg ?? null,
      usedL: m?.used_l ?? 0, usedKg: m?.used_kg ?? null,
      closeL: round2(openL + (m?.received_l ?? 0) - (m?.used_l ?? 0)), closeKg: kgAfter(openKg, m),
    }
  })
}

/** Рядки, де витрачено більше, ніж було. */
export const materialShortages = (rows: MaterialRow[]) => rows.filter((r) => r.closeL < 0 || (r.closeKg ?? 0) < 0)
