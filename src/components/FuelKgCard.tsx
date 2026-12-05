import { Card, ErrorText, fmt, inputCls, Scroll, tbl, td, th, thR } from './ui.tsx'
import { fuelKgClosing, fuelKgUsed } from '../lib/calc/index.ts'
import { saveFuelKg, type FuelType, type PeriodFuelKg, type ReceiptRow } from '../lib/db.ts'
import { useState } from 'react'

interface Props {
  periodId: string
  fuels: FuelType[]
  /** Рух пального в літрах за період (по виду): прибуло, використано всього, з них по агрегатах (генераторах). */
  litres: Map<string, { received: number; used: number; byAggregates: number; opening: number }>
  receipts: ReceiptRow[]
  fuelKg: PeriodFuelKg[]
  onChanged: () => void | Promise<void>
}

/** Кілограми для Донесення: початок і «прибуло» беруться з даних, витрату в кг вводять вручну, кінець рахується. */
export default function FuelKgCard({ periodId, fuels, litres, receipts, fuelKg, onChanged }: Props) {
  const [err, setErr] = useState<string | null>(null)
  const rows = fuels
    .filter((f) => f.kind === 'fuel')
    .map((f) => {
      const l = litres.get(f.id)
      const k = fuelKg.find((x) => x.fuel_type_id === f.id)
      const recs = receipts.filter((r) => r.fuel_type_id === f.id && r.kg != null)
      const received = recs.length ? recs.reduce((a, r) => a + (r.kg ?? 0), 0) : null
      const moved = !!l && (l.received !== 0 || l.used !== 0)
      const input = { open: k?.kg_open ?? null, received, usedWaybills: k?.kg_used_waybills ?? null, usedAggregates: k?.kg_used_aggregates ?? null, moved }
      return { f, l, k, moved, received, closing: fuelKgClosing(input), used: fuelKgUsed(input), hasData: !!l && (l.opening !== 0 || l.received !== 0 || l.used !== 0) }
    })
    .filter((r) => r.hasData)

  async function save(fuelId: string, field: 'kg_used_waybills' | 'kg_used_aggregates', raw: string, current: number | null) {
    const val = raw === '' ? null : Number(raw)
    if (val === current) return
    try { await saveFuelKg({ period_id: periodId, fuel_type_id: fuelId, [field]: val }); setErr(null); await onChanged() } catch (e) { setErr((e as Error).message) }
  }

  return (
    <Card title="Кілограми для Донесення">
      <p className="mb-3 text-sm text-muted">
        Початок у кг вводиться на екрані «Залишки на початок», «Прибуло» береться з надходжень. Тут введіть витрату в кг там, де був рух. Залишок на кінець рахується: початок + прибуло − витрата.
      </p>
      {err && <ErrorText>{err}</ErrorText>}
      <Scroll>
        <table className={`${tbl} min-w-[44rem]`}>
          <thead>
            <tr>
              <th className={th}>Пальне</th><th className={thR}>Початок, кг</th><th className={thR}>Прибуло, кг</th>
              <th className={thR}>Витрата по листах, кг</th><th className={thR}>Витрата по агрегатах, кг</th><th className={thR}>Кінець, кг</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ f, l, k, moved, received, closing }) => (
              <tr key={f.id} className="border-t border-line">
                <td className={`${td} font-semibold`}>{f.name}</td>
                <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{fmt(k?.kg_open ?? null)}</td>
                <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{fmt(received)}</td>
                {(['kg_used_waybills', 'kg_used_aggregates'] as const).map((field) => {
                  const litersHere = field === 'kg_used_aggregates' ? (l?.byAggregates ?? 0) : (l?.used ?? 0) - (l?.byAggregates ?? 0)
                  const editable = moved && litersHere > 0
                  const cur = k?.[field] ?? null
                  return (
                    <td key={field} className="px-2.5 py-1 text-right">
                      {editable ? (
                        <input
                          key={`${field}-${cur ?? ''}`} type="number" step="0.01" min="0" defaultValue={cur ?? ''}
                          aria-label={`${f.name}: ${field === 'kg_used_aggregates' ? 'витрата по агрегатах' : 'витрата по листах'}, кг`}
                          className={`${inputCls} h-8 w-28 text-right font-mono tabular-nums`}
                          onBlur={(e) => void save(f.id, field, e.target.value, cur)}
                        />
                      ) : <span className="font-mono text-muted">–</span>}
                    </td>
                  )
                })}
                <td className="px-2.5 py-1.5 text-right font-mono font-bold tabular-nums">
                  {closing != null ? fmt(closing) : moved ? <span className="font-sans text-xs font-normal text-warn">введіть витрату</span> : '–'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
    </Card>
  )
}
