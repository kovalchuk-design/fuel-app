import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { useRefs } from '../auth/Refs.tsx'
import { Button, Card, DeleteX, Empty, EditBtn, ErrorText, Field, fmt, inputCls, Modal, num, Scroll, tbl, td, th, thR } from '../components/ui.tsx'
import { usePeriodClosed } from '../hooks/usePeriodClosed.ts'
import { useAsync } from '../hooks/useAsync.ts'
import { deleteRow, insertRow, listPeriodVehicles, listWaybills, updateRow, type WaybillRow } from '../lib/db.ts'

export default function Waybills() {
  const { id = '' } = useParams()
  const { vehicles, fuels, vehicleFuels } = useRefs()
  const closed = usePeriodClosed()
  const { data, error, reload } = useAsync(() => listWaybills(id), [id])
  const pv = useAsync(() => listPeriodVehicles(id), [id])

  const [filterId, setFilterId] = useState('')
  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [vehicleId, setVehicleId] = useState('')
  const [fuel, setFuel] = useState('')
  const [numr, setNum] = useState('')
  const [used, setUsed] = useState('')
  const [recv, setRecv] = useState('')
  const [odoS, setOdoS] = useState('')
  const [odoE, setOdoE] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)

  const vehicle = vehicles.find((v) => v.id === vehicleId)
  const allowed = vehicleFuels.filter((vf) => vf.vehicle_id === vehicleId).map((vf) => fuels.find((f) => f.id === vf.fuel_type_id)!)
    .filter((f) => f.kind === 'fuel')
  // Мастила й рідини можна вписати будь-якій машині; пальне лише з її довідника.
  const lubricants = vehicle ? fuels.filter((f) => f.kind === 'lubricant') : []
  const fuelName = (fid: string) => fuels.find((f) => f.id === fid)?.name ?? fid
  const list = (data ?? []).filter((w) => !filterId || w.vehicle_id === filterId)

  /** Початок спідометра підставляється: кінець останнього листа машини, а якщо листів ще немає, початкове значення періоду. */
  function pickVehicle(vid: string) {
    setVehicleId(vid); setFuel(''); setAdded(null)
    const ends = (data ?? []).filter((w) => w.vehicle_id === vid && w.odometer_end != null).map((w) => w.odometer_end as number)
    const base = pv.data?.find((x) => x.vehicle_id === vid)?.odometer_open
    const start = ends.length ? Math.max(...ends) : base
    setOdoS(start != null ? String(start) : ''); setOdoE('')
  }

  /** Редагування: та сама форма, поля заповнені значеннями листа; спідометр не перераховується автоматично. */
  function openEdit(w: WaybillRow) {
    setErr(null); setAdded(null); setEditId(w.id)
    setVehicleId(w.vehicle_id); setFuel(w.fuel_type_id); setNum(w.number ?? '')
    setUsed(String(w.liters_used)); setRecv(String(w.liters_received))
    setOdoS(w.odometer_start != null ? String(w.odometer_start) : ''); setOdoE(w.odometer_end != null ? String(w.odometer_end) : '')
    setOpen(true)
  }

  function openForm() {
    setErr(null); setAdded(null); setEditId(null); setNum(''); setUsed(''); setRecv('')
    if (filterId) pickVehicle(filterId); else { setVehicleId(''); setFuel(''); setOdoS(''); setOdoE('') }
    setOpen(true)
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    try {
      const row = {
        vehicle_id: vehicleId, fuel_type_id: fuel, number: numr || null,
        liters_used: Number(used || 0), liters_received: Number(recv || 0),
        odometer_start: odoS ? Number(odoS) : null, odometer_end: odoE ? Number(odoE) : null,
      }
      if (editId) {
        await updateRow('waybills', editId, row)
        setOpen(false); setEditId(null); setErr(null); await reload()
        return
      }
      await insertRow('waybills', { period_id: id, ...row })
      setAdded(`Додано: ${vehicle?.name}, ${fuelName(fuel)}`)
      setNum(''); setUsed(''); setRecv(''); setErr(null)
      if (odoE) setOdoS(odoE)
      setOdoE('')
      await reload()
    } catch (x) { setErr((x as Error).message) }
  }

  return (
    <fieldset disabled={closed} className="contents">
      <Card
        title="Шляхові листи"
        aside={
          <div className="flex items-center gap-2">
            <select aria-label="Фільтр за технікою" className={`${inputCls} max-w-56`} value={filterId} onChange={(e) => setFilterId(e.target.value)}>
              <option value="">Уся техніка</option>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.seq}. {v.name}</option>)}
            </select>
            <Button onClick={openForm}>+ Додати лист</Button>
          </div>
        }
      >
        {error && <ErrorText>{error}</ErrorText>}
        {list.length === 0 ? <Empty>Листів немає. Натисніть «+ Додати лист».</Empty> : (
          <Scroll>
            <table className={`${tbl} min-w-[44rem]`}>
              <thead>
                <tr>
                  <th className={th}>Техніка</th><th className={th}>Пальне / мастило</th><th className={th}>№ листа</th>
                  <th className={thR}>Отримано, л</th><th className={thR}>Використано, л</th><th className={thR}>Спідометр, км</th><th className={`${th} w-20`} />
                </tr>
              </thead>
              <tbody>
                {list.map((w) => (
                  <tr key={w.id} className="group border-t border-line hover:bg-stripe">
                    <td className={`${td} whitespace-nowrap font-semibold`}>{vehicles.find((v) => v.id === w.vehicle_id)?.name}</td>
                    <td className={`${td} whitespace-nowrap`}>{fuelName(w.fuel_type_id)}</td>
                    <td className={`${td} font-mono`}>{w.number}</td>
                    <td className={num}>{fmt(w.liters_received)}</td>
                    <td className={num}>{fmt(w.liters_used)}</td>
                    <td className={`${num} whitespace-nowrap text-muted`}>{w.odometer_start != null ? `${w.odometer_start} → ${w.odometer_end ?? '?'}` : '–'}</td>
                    <td className="px-2"><div className="flex justify-end"><EditBtn label="Редагувати лист" onClick={() => openEdit(w)} /><DeleteX label="Видалити лист" onClick={async () => { await deleteRow('waybills', w.id); await reload() }} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        )}
      </Card>

      {open && (
        <Modal title={editId ? 'Редагувати шляховий лист' : 'Додати шляховий лист'} onClose={() => { setOpen(false); setEditId(null) }}>
          <form onSubmit={add} className="flex flex-col gap-3.5">
            <label className="flex flex-col gap-1 text-sm font-semibold">Техніка
              <select required autoFocus className={`${inputCls} font-normal`} value={vehicleId} onChange={(e) => (editId ? (setVehicleId(e.target.value), setFuel('')) : pickVehicle(e.target.value))}>
                <option value="">Оберіть</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.seq}. {v.name} ({v.military_number})</option>)}
              </select>
            </label>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm font-semibold">Пальне або мастило
                <select required className={`${inputCls} font-normal`} value={fuel} onChange={(e) => setFuel(e.target.value)} disabled={!vehicleId}>
                  <option value="">{vehicleId ? 'Оберіть' : 'Спершу оберіть техніку'}</option>
                  {vehicle && (
                    <>
                      <optgroup label="Пальне">{allowed.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>
                      <optgroup label="Мастила й рідини">{lubricants.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>
                    </>
                  )}
                </select>
              </label>
              <Field label="№ шляхового листа" value={numr} onChange={(e) => setNum(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              <Field label="Отримано, л" type="number" step="0.01" min="0" value={recv} onChange={(e) => setRecv(e.target.value)} />
              <Field label="Використано, л" type="number" step="0.01" min="0" value={used} onChange={(e) => setUsed(e.target.value)} />
            </div>
            {vehicle && !vehicle.is_generator && (
              <div className="grid grid-cols-2 gap-3.5">
                <Field label="Спідометр: початок, км" type="number" min="0" value={odoS} onChange={(e) => setOdoS(e.target.value)} />
                <Field label="Спідометр: кінець, км" type="number" min="0" value={odoE} onChange={(e) => setOdoE(e.target.value)} />
              </div>
            )}
            {err && <ErrorText>{err}</ErrorText>}
            {added && <p role="status" className="rounded-md bg-accent-soft px-3 py-2 text-sm text-accent">{added}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => { setOpen(false); setEditId(null) }}>{editId ? 'Скасувати' : 'Готово'}</Button>
              <Button>{editId ? 'Зберегти' : 'Додати лист'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </fieldset>
  )
}
