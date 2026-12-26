import { round2 } from './balance.ts'

export interface MaterialRef { id: string; kind: 'fuel' | 'lubricant'; sort: number; initial_l?: number; initial_kg?: number }
export interface MaterialMove { period_id: string; fuel_type_id: string; used_l: number; used_kg: number | null }
export interface MaterialReceipt { period_id: string; fuel_type_id: string; liters: number; kg: number | null }
export interface MaterialWaybill { period_id: string; fuel_type_id: string; liters_used: number; liters_received: number }
export interface PeriodRef { id: string; report_year: number; report_month: number }
export interface MaterialRow {
  fuelTypeId: string
  openL: number; openKg: number | null
  receivedL: number; receivedKg: number | null
  /** Витрачено всього: по шляхових листах + без листів. */
  usedL: number; usedKg: number | null
  waybillL: number; otherL: number
  /** Видано машинам по шляхових листах за місяць. */
  issuedL: number
  closeL: number; closeKg: number | null
}

const index = (p: PeriodRef) => p.report_year * 12 + p.report_month

type Month = Pick<MaterialRow, 'receivedL' | 'receivedKg' | 'usedL' | 'usedKg' | 'waybillL' | 'otherL' | 'issuedL'>

/** Рух за місяць: прибуло з надходжень; витрачено по шляхових листах плюс списане без них. Кг вводяться на все разом. */
function month(pid: string, fuelTypeId: string, moves: MaterialMove[], receipts: MaterialReceipt[], waybills: MaterialWaybill[]): Month {
  const mine = (x: { period_id: string; fuel_type_id: string }) => x.period_id === pid && x.fuel_type_id === fuelTypeId
  const recs = receipts.filter(mine)
  const move = moves.find(mine)
  const sheets = waybills.filter(mine)
  const waybillL = round2(sheets.reduce((a, w) => a + w.liters_used, 0))
  const otherL = move?.used_l ?? 0
  return {
    receivedL: round2(recs.reduce((a, r) => a + r.liters, 0)),
    // Якщо хоч одне надходження без кг, сума в кг невідома.
    receivedKg: !recs.length || recs.some((r) => r.kg == null) ? null : round2(recs.reduce((a, r) => a + (r.kg ?? 0), 0)),
    waybillL, otherL, usedL: round2(waybillL + otherL), usedKg: move?.used_kg ?? null,
    issuedL: round2(sheets.reduce((a, w) => a + w.liters_received, 0)),
  }
}

/** Кг після місяця: невідомо, якщо був рух у літрах, а його кг не введено. */
function kgAfter(open: number | null, m: Month): number | null {
  if (open == null) return null
  if ((m.receivedL && m.receivedKg == null) || (m.usedL && m.usedKg == null)) return null
  return round2(open + (m.receivedKg ?? 0) - (m.usedKg ?? 0))
}

/** Залишки мастил і рідин за звіт: стартовий залишок + рух попередніх звітів, далі рух поточного. */
export function materialRows(materials: MaterialRef[], periods: PeriodRef[], moves: MaterialMove[], receipts: MaterialReceipt[], waybills: MaterialWaybill[], periodId: string): MaterialRow[] {
  const cur = periods.find((p) => p.id === periodId)
  if (!cur) return []
  const earlier = periods.filter((p) => index(p) < index(cur)).sort((a, b) => index(a) - index(b))
  return materials.filter((m) => m.kind === 'lubricant').sort((a, b) => a.sort - b.sort).map((mat) => {
    let openL = mat.initial_l ?? 0
    let openKg: number | null = mat.initial_kg ?? 0
    for (const p of earlier) {
      const m = month(p.id, mat.id, moves, receipts, waybills)
      openL = round2(openL + m.receivedL - m.usedL)
      openKg = kgAfter(openKg, m)
    }
    const m = month(periodId, mat.id, moves, receipts, waybills)
    return { fuelTypeId: mat.id, openL, openKg, ...m, closeL: round2(openL + m.receivedL - m.usedL), closeKg: kgAfter(openKg, m) }
  })
}

/** Рядки, де витрачено або видано машинам більше, ніж було. */
export const materialShortages = (rows: MaterialRow[]) =>
  rows.filter((r) => r.closeL < 0 || (r.closeKg ?? 0) < 0 || r.issuedL > round2(r.openL + r.receivedL))

/**
 * Надходження для звірки й підсумків по машинах. Мастило може лишатись на складі, тому для нього
 * «надійшло машинам» дорівнює виданому по листах; нестачу перевіряє materialShortages. Пальне без змін.
 */
export function receiptsForBalance(
  materialIds: Set<string>, rows: { fuelTypeId: string; received: number }[], receipts: { fuelTypeId: string; liters: number }[],
): { fuelTypeId: string; liters: number }[] {
  return [
    ...receipts.filter((r) => !materialIds.has(r.fuelTypeId)),
    ...rows.filter((r) => materialIds.has(r.fuelTypeId)).map((r) => ({ fuelTypeId: r.fuelTypeId, liters: r.received })),
  ]
}
