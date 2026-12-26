import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useRefs } from '../auth/Refs.tsx'
import DocumentsPanel from '../components/DocumentsPanel.tsx'
import FuelKgCard from '../components/FuelKgCard.tsx'
import { Button, Card, ConfirmDialog, ErrorText, fmt, num, Scroll, tbl, td, th, thR } from '../components/ui.tsx'
import { useAsync } from '../hooks/useAsync.ts'
import { usePeriodCtx } from '../hooks/usePeriodClosed.ts'
import { aggregateByFuel, buildVehicleFuelRows, materialRows, materialShortages, receiptsForBalance, reconcileReceipts, validatePeriod, vehicleOdometers } from '../lib/calc/index.ts'
import { getPeriod, getSettings, listBalances, listFuelKg, listMaterialMoves, listPeriods, listPeriodVehicles, listReceipts, listReceiptsOf, listWaybills, listWaybillsOf, loadCarryCheck, setPeriodStatus } from '../lib/db.ts'

export default function Reconcile() {
  const { id = '' } = useParams()
  const { vehicles, fuels, vehicleFuels } = useRefs()
  const ctx = usePeriodCtx()
  const [confirm, setConfirm] = useState<'close' | 'open' | null>(null)
  const [stErr, setStErr] = useState<string | null>(null)
  const { data, error, reload } = useAsync(async () => {
    const [bal, rec, wb, period, settings, pv, fuelKg, carry, periods, moves, materialReceipts, materialWaybills] = await Promise.all([listBalances(id), listReceipts(id), listWaybills(id), getPeriod(id), getSettings(), listPeriodVehicles(id), listFuelKg(id), loadCarryCheck(id), listPeriods(), listMaterialMoves(), listReceiptsOf(fuels.filter((f) => f.kind === 'lubricant').map((f) => f.id)), listWaybillsOf(fuels.filter((f) => f.kind === 'lubricant').map((f) => f.id))])
    return { bal, rec, wb, period, settings, pv, fuelKg, carry, periods, moves, materialReceipts, materialWaybills }
  }, [id])
  if (error) return <ErrorText>{error}</ErrorText>
  if (!data) return <p className="text-muted">Завантаження…</p>

  const waybills = data.wb.map((w) => ({
    vehicleId: w.vehicle_id, fuelTypeId: w.fuel_type_id, litersUsed: w.liters_used, litersReceived: w.liters_received,
    odometerStart: w.odometer_start, odometerEnd: w.odometer_end,
  }))
  const rows = buildVehicleFuelRows(data.bal.map((b) => ({ vehicleId: b.vehicle_id, fuelTypeId: b.fuel_type_id, opening: b.opening })), waybills)
  const materialIds = new Set(fuels.filter((f) => f.kind === 'lubricant').map((f) => f.id))
  const receipts = receiptsForBalance(materialIds, rows, data.rec.map((r) => ({ fuelTypeId: r.fuel_type_id, liters: r.liters })))
  const odo = vehicleOdometers(new Map(data.pv.map((x) => [x.vehicle_id, x.odometer_open])), waybills)
  const totals = aggregateByFuel(rows, receipts).filter((t) => !materialIds.has(t.fuelTypeId))
  const recon = reconcileReceipts(rows, receipts).filter((r) => !materialIds.has(r.fuelTypeId) && (r.supplier !== 0 || r.distributed !== 0))
  const materials = materialRows(fuels, data.periods, data.moves, data.materialReceipts, data.materialWaybills, id)
  const issues = [
    ...validatePeriod(rows, receipts, waybills),
    ...materialShortages(materials).map((m) => ({ vehicleId: undefined, fuelTypeId: m.fuelTypeId, message: 'витрачено або видано більше, ніж є (крок «Мастила й рідини»)' })),
  ]
  const fname = (f: string) => fuels.find((x) => x.id === f)?.name ?? f
  const vname = (v: string) => vehicles.find((x) => x.id === v)?.name ?? v
  const empty = rows.length === 0 && receipts.length === 0
  const closed = data.period.status === 'closed'
  const canClose = issues.length === 0 && rows.length > 0
  async function changeStatus(to: 'draft' | 'closed') {
    setConfirm(null); setStErr(null)
    try { await setPeriodStatus(id, to); await reload(); ctx?.refreshPeriod?.() } catch (x) { setStErr((x as Error).message) }
  }

  return (
    <div className="flex flex-col gap-5">
      {empty ? (
        <div role="status" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-muted">Немає даних для звірки. Додайте надходження й шляхові листи.</div>
      ) : issues.length === 0 ? (
        <div role="status" className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3">
          <p className="font-bold text-accent">Усе зійшлось</p>
          <p className="text-sm text-ink/80">Розподіл по авто дорівнює надходженню від постачальника по кожному виду пального. Документи можна завантажувати.</p>
        </div>
      ) : (
        <div role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3">
          <p className="font-bold text-danger">Розбіжностей: {issues.length}. Документи заблоковані</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-ink/90">
            {issues.map((i, k) => <li key={k}>{[i.vehicleId && vname(i.vehicleId), i.fuelTypeId && fname(i.fuelTypeId), i.message].filter(Boolean).join(': ')}</li>)}
          </ul>
        </div>
      )}

      {data.carry.mismatches.length > 0 && (
        <div role="alert" className="rounded-lg border border-warn/30 bg-warn-soft px-4 py-3">
          <p className="font-bold text-warn">Початок не збігається із закриттям попереднього звіту: {data.carry.mismatches.length} {data.carry.mismatches.length === 1 ? 'пара' : 'пар'}</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-ink/90">
            {data.carry.mismatches.slice(0, 8).map((m) => (
              <li key={m.vehicleId + m.fuelTypeId}>{vname(m.vehicleId)}: {fname(m.fuelTypeId)}: очікується {fmt(m.expected)}, зараз {fmt(m.actual)}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm">Документи можна завантажити, але перевірте цифри. <Link className="font-semibold text-accent underline" to="../balances">Відкрити «Залишки на початок»</Link></p>
        </div>
      )}

      <fieldset disabled={closed} className="contents">
        <FuelKgCard
          periodId={id} fuels={fuels} receipts={data.rec} fuelKg={data.fuelKg} onChanged={reload}
          litres={new Map(totals.map((t) => [t.fuelTypeId, {
            opening: t.opening, received: t.received, used: t.used,
            byAggregates: rows.filter((r) => r.fuelTypeId === t.fuelTypeId && vehicles.find((v) => v.id === r.vehicleId)?.is_generator).reduce((a, r) => a + r.used, 0),
          }]))}
        />
      </fieldset>

      <DocumentsPanel
        blocked={issues.length > 0 || rows.length === 0}
        input={{ period: data.period, vehicles, fuels, vehicleFuels, balances: data.bal, periodVehicles: data.pv, fuelKg: data.fuelKg, receipts: data.rec, waybills: data.wb, materials, settings: data.settings }}
      />

      <Card title="Закриття місяця">
        {stErr && <ErrorText>{stErr}</ErrorText>}
        {closed ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="mr-auto text-sm text-muted">Звіт закрито: надходження, листи, залишки й кг змінювати не можна. Наступний місяць уже може спиратися на ці залишки.</p>
            <Button variant="ghost" onClick={() => setConfirm('open')}>Відкрити знову</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="mr-auto text-sm text-muted">{canClose ? 'Коли документи перевірені й відправлені, закрийте місяць, щоб ніхто випадково не змінив цифри.' : 'Закрити можна, коли немає розбіжностей у звірці й є дані.'}</p>
            <Button disabled={!canClose} onClick={() => setConfirm('close')}>Закрити місяць</Button>
          </div>
        )}
      </Card>

      {confirm && (
        <ConfirmDialog
          title={confirm === 'close' ? 'Закрити місяць?' : 'Відкрити звіт знову?'}
          message={confirm === 'close' ? 'Після закриття дані звіту стануть лише для читання. Відкрити його знову можна, доки не створено наступний звіт.' : 'Дані знову можна буде змінювати. Якщо створено пізніший звіт, відкрити не вдасться.'}
          confirmLabel={confirm === 'close' ? 'Закрити' : 'Відкрити'}
          onConfirm={() => void changeStatus(confirm === 'close' ? 'closed' : 'draft')} onCancel={() => setConfirm(null)}
        />
      )}

      <Card title="Звірка надходжень">
        <Scroll>
          <table className={tbl}>
            <thead><tr><th className={th}>Пальне</th><th className={thR}>Від постачальника, л</th><th className={thR}>Розподілено по авто, л</th><th className={thR}>Різниця</th></tr></thead>
            <tbody>
              {recon.map((r) => (
                <tr key={r.fuelTypeId} className={`border-t border-line ${r.ok ? '' : 'bg-danger-soft'}`}>
                  <td className={`${td} font-semibold`}>{fname(r.fuelTypeId)}</td>
                  <td className={num}>{fmt(r.supplier)}</td>
                  <td className={num}>{fmt(r.distributed)}</td>
                  <td className="px-2.5 py-1.5 text-right">
                    <span className={`rounded-full px-2 py-0.5 font-mono text-xs font-medium ${r.ok ? 'bg-accent-soft text-accent' : 'bg-danger text-white'}`}>{r.ok ? 'збігається' : fmt(r.diff)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </Card>

      <Card title="Зведення по видах пального (для Донесення), л">
        <Scroll>
          <table className={tbl}>
            <thead><tr><th className={th}>Пальне</th><th className={thR}>На початок</th><th className={thR}>Прибуло</th><th className={thR}>Витрата</th><th className={thR}>На кінець</th></tr></thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.fuelTypeId} className="border-t border-line hover:bg-stripe">
                  <td className={`${td} font-semibold`}>{fname(t.fuelTypeId)}</td>
                  {[t.opening, t.received, t.used, t.closing].map((n, k) => <td key={k} className={`${num} ${k === 3 ? 'font-bold' : ''}`}>{fmt(n)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </Card>

      <Card title="По техніці (для Розшифровки), л">
        <Scroll>
          <table className={tbl}>
            <thead><tr><th className={th}>Техніка</th><th className={th}>Пальне</th><th className={thR}>Пробіг, км</th><th className={thR}>Початок</th><th className={thR}>Отримано</th><th className={thR}>Використано</th><th className={thR}>Кінець</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.vehicleId + r.fuelTypeId} className="border-t border-line hover:bg-stripe">
                  <td className={`${td} font-semibold`}>{vname(r.vehicleId)}</td><td className={td}>{fname(r.fuelTypeId)}</td>
                  <td className={`${num} text-muted`}>{rows[i - 1]?.vehicleId === r.vehicleId ? '' : fmt(odo(r.vehicleId).km)}</td>
                  {[r.opening, r.received, r.used, r.closing].map((n, k) => <td key={k} className={`${num} ${k === 3 ? 'font-bold' : ''}`}>{fmt(n)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </Card>
    </div>
  )
}
