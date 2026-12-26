import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useRefs } from '../auth/Refs.tsx'
import { Card, ErrorText, fmt, inputCls, num, Scroll, tbl, td, th, thR } from '../components/ui.tsx'
import { useAsync } from '../hooks/useAsync.ts'
import { usePeriodClosed } from '../hooks/usePeriodClosed.ts'
import { materialRows, materialShortages, type MaterialRow } from '../lib/calc/index.ts'
import { listMaterialMoves, listPeriods, listReceiptsOf, listWaybillsOf, saveMaterialMove } from '../lib/db.ts'

/** Мастила й рідини: прибуло і витрачено за місяць загалом по частині; залишки рахуються самі. */
export default function Materials() {
  const { id = '' } = useParams()
  const { fuels } = useRefs()
  const closed = usePeriodClosed()
  const { data, error, reload } = useAsync(async () => {
    const ids = fuels.filter((f) => f.kind === 'lubricant').map((f) => f.id)
    const [periods, moves, receipts, waybills] = await Promise.all([listPeriods(), listMaterialMoves(), listReceiptsOf(ids), listWaybillsOf(ids)])
    return { periods, moves, receipts, waybills }
  }, [id])
  const [err, setErr] = useState<string | null>(null)
  const rows = data ? materialRows(fuels, data.periods, data.moves, data.receipts, data.waybills, id) : []
  const name = (fid: string) => fuels.find((f) => f.id === fid)?.name ?? fid
  const short = materialShortages(rows)

  async function save(r: MaterialRow, field: 'used_l' | 'used_kg', raw: string, current: number | null) {
    const isKg = field.endsWith('kg')
    const val = raw === '' ? (isKg ? null : 0) : Number(raw)
    if (val === current) return
    try { await saveMaterialMove({ period_id: id, fuel_type_id: r.fuelTypeId, [field]: val }); setErr(null); await reload() } catch (x) { setErr((x as Error).message) }
  }

  const input = (r: MaterialRow, field: 'used_l' | 'used_kg', current: number | null, label: string) => (
    <td className="px-1.5 py-1 text-right">
      <input
        key={`${id}-${field}-${current ?? ''}`} type="number" step="0.01" min="0" defaultValue={(field.endsWith('kg') ? current : current || null) ?? ''}
        aria-label={`${name(r.fuelTypeId)}: ${label}`} className={`${inputCls} h-8 w-20 text-right font-mono tabular-nums`}
        onBlur={(e) => void save(r, field, e.target.value, current)}
      />
    </td>
  )

  return (
    <fieldset disabled={closed} className="contents">
      <Card title="Мастила й рідини">
        <p className="mb-3 text-sm text-muted">Прибуло береться з кроку <Link to="../receipts" className="font-semibold text-accent underline">«Надходження»</Link>. Витрата зі шляхових листів підставляється сама. У «Без листів» впишіть лише те, що списано не по листах. Кг витрати вписуйте на всю витрату разом. Залишок на початок переходить із попереднього звіту. Без кг залишок у кг буде невідомий.</p>
        {(error || err) && <ErrorText>{error ?? err}</ErrorText>}
        {short.length > 0 && <ErrorText>Витрачено або видано більше, ніж є: {short.map((r) => name(r.fuelTypeId)).join(', ')}.</ErrorText>}
        <Scroll>
          <table className={`${tbl} min-w-[52rem]`}>
            <thead>
              <tr>
                <th className={th}>Назва</th><th className={thR}>Початок, л</th><th className={thR}>Початок, кг</th>
                <th className={thR}>Прибуло, л</th><th className={thR}>Прибуло, кг</th><th className={thR}>По листах, л</th><th className={thR}>Без листів, л</th><th className={thR}>Витрачено, кг</th>
                <th className={thR}>Кінець, л</th><th className={thR}>Кінець, кг</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.fuelTypeId} className={`border-t border-line ${short.includes(r) ? 'bg-danger-soft' : ''}`}>
                  <td className={`${td} font-semibold`}>{name(r.fuelTypeId)}</td>
                  <td className={num}>{fmt(r.openL)}</td><td className={num}>{fmt(r.openKg)}</td>
                  <td className={num}>{r.receivedL ? fmt(r.receivedL) : '–'}</td><td className={num}>{fmt(r.receivedKg)}</td>
                  <td className={num}>{r.waybillL ? fmt(r.waybillL) : '–'}</td>
                  {input(r, 'used_l', r.otherL, 'витрачено без листів, л')}
                  {input(r, 'used_kg', r.usedKg, 'витрачено, кг')}
                  <td className={`${num} font-bold`}>{fmt(r.closeL)}</td><td className={`${num} font-bold`}>{fmt(r.closeKg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </Card>
    </fieldset>
  )
}
