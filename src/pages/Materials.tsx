import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { useRefs } from '../auth/Refs.tsx'
import { Button, Card, ErrorText, Field, fmt, inputCls, Modal, num, Scroll, tbl, td, th, thR } from '../components/ui.tsx'
import { useAsync } from '../hooks/useAsync.ts'
import { usePeriodClosed, usePeriodCtx } from '../hooks/usePeriodClosed.ts'
import { materialRows, materialShortages, type MaterialMove, type MaterialRow } from '../lib/calc/index.ts'
import { addMaterial, listMaterialMoves, listPeriods, saveMaterialMove, type Period } from '../lib/db.ts'

/** Мастила й рідини: прибуло і витрачено за місяць загалом по частині; залишки рахуються самі. */
export default function Materials() {
  const { id = '' } = useParams()
  const { fuels, reload: reloadRefs } = useRefs()
  const period = usePeriodCtx()?.period
  const closed = usePeriodClosed()
  const { data, error, reload } = useAsync(async () => {
    const [periods, moves] = await Promise.all([listPeriods(), listMaterialMoves()])
    return { periods, moves }
  }, [id])
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const rows = data ? materialRows(fuels, data.periods, data.moves, id) : []
  const name = (fid: string) => fuels.find((f) => f.id === fid)?.name ?? fid
  const short = materialShortages(rows)

  async function save(r: MaterialRow, field: keyof Omit<MaterialMove, 'period_id' | 'fuel_type_id'>, raw: string, current: number | null) {
    const isKg = field.endsWith('kg')
    const val = raw === '' ? (isKg ? null : 0) : Number(raw)
    if (val === current) return
    try { await saveMaterialMove({ period_id: id, fuel_type_id: r.fuelTypeId, [field]: val }); setErr(null); await reload() } catch (x) { setErr((x as Error).message) }
  }

  const input = (r: MaterialRow, field: 'received_l' | 'received_kg' | 'used_l' | 'used_kg', current: number | null, label: string) => (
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
      <Card title="Мастила й рідини" aside={<Button onClick={() => setAdding(true)}>+ Нова позиція</Button>}>
        <p className="mb-3 text-sm text-muted">Впишіть, скільки прибуло і скільки витрачено за місяць. Залишок на початок переходить із попереднього звіту. Якщо змінюєте літри, впишіть і кг: інакше залишок у кг буде невідомий.</p>
        {(error || err) && <ErrorText>{error ?? err}</ErrorText>}
        {short.length > 0 && <ErrorText>Витрачено більше, ніж є: {short.map((r) => name(r.fuelTypeId)).join(', ')}.</ErrorText>}
        <Scroll>
          <table className={`${tbl} min-w-[52rem]`}>
            <thead>
              <tr>
                <th className={th}>Назва</th><th className={thR}>Початок, л</th><th className={thR}>Початок, кг</th>
                <th className={thR}>Прибуло, л</th><th className={thR}>Прибуло, кг</th><th className={thR}>Витрачено, л</th><th className={thR}>Витрачено, кг</th>
                <th className={thR}>Кінець, л</th><th className={thR}>Кінець, кг</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.fuelTypeId} className={`border-t border-line ${short.includes(r) ? 'bg-danger-soft' : ''}`}>
                  <td className={`${td} font-semibold`}>{name(r.fuelTypeId)}</td>
                  <td className={num}>{fmt(r.openL)}</td><td className={num}>{fmt(r.openKg)}</td>
                  {input(r, 'received_l', r.receivedL, 'прибуло, л')}
                  {input(r, 'received_kg', r.receivedKg, 'прибуло, кг')}
                  {input(r, 'used_l', r.usedL, 'витрачено, л')}
                  {input(r, 'used_kg', r.usedKg, 'витрачено, кг')}
                  <td className={`${num} font-bold`}>{fmt(r.closeL)}</td><td className={`${num} font-bold`}>{fmt(r.closeKg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </Card>
      {adding && period && (
        <NewMaterial period={period} onClose={() => setAdding(false)} onAdded={async () => { await reloadRefs(); await reload(); setAdding(false) }} />
      )}
    </fieldset>
  )
}

function NewMaterial({ period, onClose, onAdded }: { period: Period; onClose: () => void; onAdded: () => Promise<void> }) {
  const [name, setName] = useState('')
  const [liters, setLiters] = useState('')
  const [kg, setKg] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      await addMaterial({ periodId: period.id, name, liters: Number(liters), kg: kg ? Number(kg) : null })
      await onAdded()
    } catch (x) { setErr((x as Error).message); setBusy(false) }
  }

  return (
    <Modal title="Нова позиція" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <p className="text-sm text-muted">Перший об'єм запишеться як «Прибуло» в цьому місяці. Позиція з'явиться в цьому й наступних звітах.</p>
        <Field label="Назва" hint="Так, як має бути в Донесенні" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Перший об'єм, л" type="number" step="0.01" min="0.01" required value={liters} onChange={(e) => setLiters(e.target.value)} />
          <Field label="кг" hint="Необов'язково" type="number" step="0.01" min="0" value={kg} onChange={(e) => setKg(e.target.value)} />
        </div>
        {err && <ErrorText>{err}</ErrorText>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Скасувати</Button>
          <Button disabled={busy}>Додати</Button>
        </div>
      </form>
    </Modal>
  )
}
