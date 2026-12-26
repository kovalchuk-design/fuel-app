import { Fragment, useState } from 'react'
import { useOutletContext, useParams } from 'react-router'
import { useRefs } from '../auth/Refs.tsx'
import { Button, Card, ConfirmDialog, ErrorText, fmt, inputCls, num, Scroll, tbl, td, th, thR } from '../components/ui.tsx'
import { summarizeByFuel } from '../lib/calc/index.ts'
import { usePeriodClosed } from '../hooks/usePeriodClosed.ts'
import { useAsync } from '../hooks/useAsync.ts'
import { applyCarryOpenings, listBalances, listFuelKg, listPeriodVehicles, loadCarryCheck, saveBalance, saveFuelKg, saveOdometerOpen } from '../lib/db.ts'
import { monthName } from '../lib/months.ts'

/** Залишки на початок періоду: для першого періоду вводяться вручну, далі переносяться автоматично. */
export default function Balances() {
  const { id = '' } = useParams()
  const { vehicles, fuels, vehicleFuels } = useRefs()
  const { data, error, reload } = useAsync(() => listBalances(id), [id])
  const odo = useAsync(() => listPeriodVehicles(id), [id])
  const kg = useAsync(() => listFuelKg(id), [id])
  const carry = useAsync(() => loadCarryCheck(id), [id])
  // Значок «⚠» на кроці періоду оновлюється одразу після змін на цьому екрані.
  const layout = useOutletContext<{ refreshCarry?: () => void } | null>()
  const closed = usePeriodClosed()
  const recheck = async () => { await carry.reload(); layout?.refreshCarry?.() }
  const [confirmAll, setConfirmAll] = useState(false)
  const mismatches = new Map((carry.data?.mismatches ?? []).map((m) => [`${m.vehicleId}|${m.fuelTypeId}`, m]))
  const prevName = carry.data?.prev ? monthName(carry.data.prev.report_month) : ''

  async function applyOne(vehicleId: string, fuelTypeId: string, opening: number) {
    await applyCarryOpenings(id, [{ vehicleId, fuelTypeId, opening }])
    await Promise.all([reload(), recheck()])
  }
  async function applyAll() {
    setConfirmAll(false)
    await applyCarryOpenings(id, (carry.data?.mismatches ?? []).map((m) => ({ vehicleId: m.vehicleId, fuelTypeId: m.fuelTypeId, opening: m.expected })))
    await Promise.all([reload(), recheck()])
  }
  const summary = summarizeByFuel(fuels, (data ?? []).map((b) => ({ fuelTypeId: b.fuel_type_id, opening: b.opening })))
  const get = (v: string, f: string) => data?.find((b) => b.vehicle_id === v && b.fuel_type_id === f)

  return (
    <fieldset disabled={closed} className="contents">
    <div className="flex flex-col gap-5">
    <Card title="Залишки пального в баках на початок періоду, л">
      {error && <ErrorText>{error}</ErrorText>}
      {carry.data?.prev && mismatches.size > 0 && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3">
          <p className="mr-auto text-sm text-ink">
            <strong className="text-warn">Початок не збігається із закриттям ({prevName}): {mismatches.size} {mismatches.size === 1 ? 'пара' : 'пар'}.</strong>{' '}
            Такі рядки підсвічені нижче з очікуваним значенням.
          </p>
          <Button variant="ghost" onClick={() => setConfirmAll(true)}>Підставити всі очікувані</Button>
        </div>
      )}
      {carry.data?.prev && mismatches.size === 0 && (
        <p className="mb-4 rounded-md bg-accent-soft px-3 py-2 text-sm text-accent">Початок збігається із закриттям попереднього звіту ({prevName}).</p>
      )}
      <Scroll>
        <table className={`${tbl} min-w-[44rem]`}>
          <thead>
            <tr><th className={`${th} w-12`}>№</th><th className={`${th} w-64`}>Техніка</th><th className={`${th} w-64`}>Пальне</th><th className={`${thR} w-36`}>Залишок, л</th><th className={th} /></tr>
          </thead>
          <tbody>
            {vehicles.flatMap((v, vi) =>
              [
                ...vehicleFuels.filter((vf) => vf.vehicle_id === v.id),
                // Залишок мастила, виданого машині понад її довідник, теж видно й можна виправити.
                ...fuels.filter((f) => f.kind === 'lubricant' && !vehicleFuels.some((x) => x.vehicle_id === v.id && x.fuel_type_id === f.id)
                  && (get(v.id, f.id)?.opening || mismatches.has(`${v.id}|${f.id}`))).map((f) => ({ fuel_type_id: f.id })),
              ].map((vf, i) => {
                const cur = get(v.id, vf.fuel_type_id)
                const mm = mismatches.get(`${v.id}|${vf.fuel_type_id}`)
                return (
                  <tr key={v.id + vf.fuel_type_id} className={`${mm ? 'bg-warn-soft' : vi % 2 === 1 ? 'bg-stripe' : 'bg-surface'} ${i === 0 ? 'border-t border-line' : ''}`}>
                    <td className={`${td} font-mono text-muted`}>{i === 0 ? v.seq : ''}</td>
                    <td className={`${td} font-semibold`}>{i === 0 ? v.name : ''}</td>
                    <td className={td}>{fuels.find((f) => f.id === vf.fuel_type_id)?.name}</td>
                    <td className="px-2.5 py-1 text-right">
                      <input
                        key={(cur?.opening ?? 0) + '-' + (data?.length ?? 0)}
                        aria-label={`Залишок: ${v.name}, ${fuels.find((f) => f.id === vf.fuel_type_id)?.name}`}
                        type="number" step="0.01" min="0" className={`${inputCls} h-8 w-28 text-right font-mono tabular-nums`}
                        defaultValue={cur ? cur.opening : ''} placeholder={fmt(0)}
                        onBlur={async (e) => {
                          const val = e.target.value === '' ? 0 : Number(e.target.value)
                          if (val === (cur?.opening ?? 0)) return // без змін (і без порожнього рядка «0») нічого не зберігаємо
                          await saveBalance({ period_id: id, vehicle_id: v.id, fuel_type_id: vf.fuel_type_id, opening: val, measured_closing: cur?.measured_closing ?? null })
                          await Promise.all([reload(), recheck()])
                        }}
                      />
                    </td>
                    <td className="px-2.5 text-xs">
                      {mm && (
                        <span className="inline-flex flex-wrap items-center gap-2 text-warn">
                          <span>очікується <strong className="font-mono tabular-nums">{fmt(mm.expected)}</strong> (зараз на {fmt(Math.abs(mm.diff))} {mm.diff > 0 ? 'більше' : 'менше'})</span>
                          <button type="button" className="rounded border border-warn/40 bg-surface px-2 py-0.5 font-semibold hover:bg-warn-soft" onClick={() => void applyOne(v.id, vf.fuel_type_id, mm.expected)}>Підставити</button>
                        </span>
                      )}
                    </td>
                  </tr>
                )
              }),
            )}
          </tbody>
        </table>
      </Scroll>

      <div className="mt-6 border-t-2 border-ink pt-4">
        <h3 className="mb-2 text-sm font-bold">Разом по видах пального, л</h3>
        <Scroll>
          <table className={`${tbl} min-w-[24rem]`}>
            <thead><tr><th className={`${th} w-80`}>Вид пального</th><th className={`${thR} w-36`}>Залишок, л</th><th className={th} /></tr></thead>
            <tbody>
              {summary.groups.map((g) => (
                <Fragment key={g.title}>
                  <tr className="border-t border-line bg-stripe"><td className={`${td} font-bold`}>{g.title}</td><td className={`${num} font-bold`}>{fmt(g.total)}</td><td /></tr>
                  {g.rows.map((r) => (
                    <tr key={r.fuelTypeId} className="border-t border-line">
                      <td className={`${td} pl-6`}>{r.name}</td><td className={num}>{fmt(r.liters)}</td><td />
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr className="border-t-2 border-ink"><td className={`${td} font-bold`}>Усього пального</td><td className={`${num} font-bold`}>{fmt(summary.total)}</td><td /></tr>
            </tbody>
          </table>
        </Scroll>
      </div>
    </Card>

    <Card title="Спідометр на початок періоду, км">
      {odo.error && <ErrorText>{odo.error}</ErrorText>}
      <Scroll>
        <table className={`${tbl} min-w-[30rem]`}>
          <thead><tr><th className={`${th} w-12`}>№</th><th className={`${th} w-64`}>Техніка</th><th className={`${thR} w-36`}>Показник, км</th><th className={th} /></tr></thead>
          <tbody>
            {vehicles.filter((v) => !v.is_generator).map((v, vi) => {
              const cur = odo.data?.find((x) => x.vehicle_id === v.id)
              return (
                <tr key={v.id} className={`${vi % 2 === 1 ? 'bg-stripe' : 'bg-surface'} border-t border-line`}>
                  <td className={`${td} font-mono text-muted`}>{v.seq}</td>
                  <td className={`${td} font-semibold`}>{v.name}</td>
                  <td className="px-2.5 py-1 text-right">
                    <input
                      key={(cur?.odometer_open ?? '') + '-' + (odo.data?.length ?? 0)}
                      aria-label={`Спідометр на початок: ${v.name}`}
                      type="number" min="0" className={`${inputCls} h-8 w-32 text-right font-mono tabular-nums`}
                      defaultValue={cur?.odometer_open ?? ''}
                      onBlur={async (e) => {
                        const val = e.target.value === '' ? null : Number(e.target.value)
                        if (val === (cur?.odometer_open ?? null)) return
                        await saveOdometerOpen({ period_id: id, vehicle_id: v.id, odometer_open: val })
                        await odo.reload()
                      }}
                    />
                  </td>
                  <td />
                </tr>
              )
            })}
          </tbody>
        </table>
      </Scroll>
    </Card>

    <Card title="Залишок у кілограмах на початок періоду (для Донесення)">
      {kg.error && <ErrorText>{kg.error}</ErrorText>}
      <p className="mb-3 text-sm text-muted">Кілограми ведуться окремо від літрів. У новому звіті кг на початок підставляється із закриття попереднього (початок + прибуло − витрата в кг); якщо витрату в кг не вводили, введіть початок вручну.</p>
      <Scroll>
        <table className={`${tbl} min-w-[30rem]`}>
          <thead><tr><th className={`${th} w-80`}>Пальне</th><th className={`${thR} w-36`}>Залишок, кг</th><th className={th} /></tr></thead>
          <tbody>
            {fuels.filter((f) => f.kind === 'fuel').map((f, i) => {
              const cur = kg.data?.find((x) => x.fuel_type_id === f.id)
              return (
                <tr key={f.id} className={`${i % 2 === 1 ? 'bg-stripe' : 'bg-surface'} border-t border-line`}>
                  <td className={`${td} font-semibold`}>{f.name}</td>
                  <td className="px-2.5 py-1 text-right">
                    <input
                      key={(cur?.kg_open ?? '') + '-' + (kg.data?.length ?? 0)}
                      aria-label={`Залишок у кг на початок: ${f.name}`}
                      type="number" step="0.01" min="0" className={`${inputCls} h-8 w-32 text-right font-mono tabular-nums`}
                      defaultValue={cur?.kg_open ?? ''}
                      onBlur={async (e) => {
                        const val = e.target.value === '' ? null : Number(e.target.value)
                        if (val === (cur?.kg_open ?? null)) return
                        await saveFuelKg({ period_id: id, fuel_type_id: f.id, kg_open: val })
                        await kg.reload()
                      }}
                    />
                  </td>
                  <td />
                </tr>
              )
            })}
          </tbody>
        </table>
      </Scroll>
    </Card>
    {confirmAll && (
      <ConfirmDialog
        title="Підставити очікувані залишки?"
        message={`Початок ${mismatches.size} ${mismatches.size === 1 ? 'пари' : 'пар'} буде замінено закриттям попереднього звіту (${prevName}). Значення, введені вручну, перезапишуться.`}
        confirmLabel="Підставити" onConfirm={() => void applyAll()} onCancel={() => setConfirmAll(false)}
      />
    )}
    </div>
    </fieldset>
  )
}
