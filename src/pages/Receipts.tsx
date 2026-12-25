import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { useRefs } from '../auth/Refs.tsx'
import NewFuelModal from '../components/NewFuelModal.tsx'
import NewMaterialModal from '../components/NewMaterialModal.tsx'
import { Button, Card, DeleteX, Empty, EditBtn, ErrorText, Field, fmt, inputCls, Modal, num, Scroll, tbl, td, th, thR } from '../components/ui.tsx'
import { usePeriodClosed, usePeriodCtx } from '../hooks/usePeriodClosed.ts'
import { useAsync } from '../hooks/useAsync.ts'
import { deleteRow, insertRow, listReceipts, updateRow, type ReceiptRow } from '../lib/db.ts'

export default function Receipts() {
  const { id = '' } = useParams()
  const { fuels, reload: reloadRefs } = useRefs()
  const period = usePeriodCtx()?.period
  const [adding, setAdding] = useState<'fuel' | 'material' | null>(null)
  const closed = usePeriodClosed()
  const { data, error, reload } = useAsync(() => listReceipts(id), [id])
  const [fuel, setFuel] = useState('')
  const [liters, setLiters] = useState('')
  const [kg, setKg] = useState('')
  const [doc, setDoc] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const name = (fid: string) => fuels.find((f) => f.id === fid)?.name ?? fid
  const isMaterial = (fid: string) => fuels.find((f) => f.id === fid)?.kind === 'lubricant'
  const totals = [
    { label: 'Разом пальне', rows: (data ?? []).filter((r) => !isMaterial(r.fuel_type_id)) },
    { label: 'Разом мастила й рідини', rows: (data ?? []).filter((r) => isMaterial(r.fuel_type_id)) },
  ].filter((t) => t.rows.length > 0)
  const options = (kind: 'fuel' | 'lubricant') => fuels.filter((f) => f.kind === kind).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)

  function openEdit(r: ReceiptRow) {
    setErr(null); setEditId(r.id)
    setFuel(r.fuel_type_id); setLiters(String(r.liters)); setKg(r.kg != null ? String(r.kg) : ''); setDoc(r.doc_ref ?? '')
  }
  const closeEdit = () => { setEditId(null); setFuel(''); setLiters(''); setKg(''); setDoc(''); setErr(null) }

  async function add(e: FormEvent) {
    e.preventDefault()
    const row = { fuel_type_id: fuel, liters: Number(liters), kg: kg ? Number(kg) : null, doc_ref: doc || null }
    try {
      if (editId) { await updateRow('supplier_receipts', editId, row); closeEdit(); await reload(); return }
      await insertRow('supplier_receipts', { period_id: id, ...row })
      setLiters(''); setKg(''); setDoc(''); setErr(null); await reload()
    } catch (x) { setErr((x as Error).message) }
  }

  /** Одна й та сама форма: праворуч для додавання, у вікні для редагування. */
  const form = (
    <form onSubmit={add} className="flex flex-col gap-3.5">
      <label className="flex flex-col gap-1 text-sm font-semibold">Пальне або мастило
        <select required className={`${inputCls} font-normal`} value={fuel} onChange={(e) => setFuel(e.target.value)}>
          <option value="">Оберіть</option>
          <optgroup label="Пальне">{options('fuel')}</optgroup>
          <optgroup label="Мастила й рідини">{options('lubricant')}</optgroup>
        </select>
      </label>
      {!editId && (
        <div className="-mt-2 flex flex-col items-start gap-1">
          <button type="button" onClick={() => setAdding('fuel')} className="text-sm font-semibold text-accent hover:underline">+ Новий вид пального</button>
          <button type="button" onClick={() => setAdding('material')} className="text-sm font-semibold text-accent hover:underline">+ Нове мастило чи рідина</button>
        </div>
      )}
      <Field label="Літри" type="number" step="0.01" min="0" required value={liters} onChange={(e) => setLiters(e.target.value)} />
      <Field label="кг" hint="Лише для відображення в Донесенні" type="number" step="0.01" min="0" value={kg} onChange={(e) => setKg(e.target.value)} />
      <Field label="№ роздавальної відомості" value={doc} onChange={(e) => setDoc(e.target.value)} />
      {err && <ErrorText>{err}</ErrorText>}
      {editId ? (
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={closeEdit}>Скасувати</Button>
          <Button>Зберегти</Button>
        </div>
      ) : <Button>Додати</Button>}
    </form>
  )

  return (
    <fieldset disabled={closed} className="contents">
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
      <Card title="Надходження від постачальника">
        {error && <ErrorText>{error}</ErrorText>}
        {data?.length === 0 ? <Empty>Надходжень ще немає. Додайте перше справа.</Empty> : (
          <Scroll>
            <table className={tbl}>
              <thead><tr><th className={th}>Назва</th><th className={thR}>Літри</th><th className={thR}>кг</th><th className={th}>Документ</th><th className={th} /></tr></thead>
              <tbody>
                {data?.map((r) => (
                  <tr key={r.id} className="group border-t border-line hover:bg-stripe">
                    <td className={`${td} font-semibold`}>{name(r.fuel_type_id)}</td>
                    <td className={num}>{fmt(r.liters)}</td>
                    <td className={`${num} text-muted`}>{fmt(r.kg)}</td>
                    <td className={td}>{r.doc_ref}</td>
                    <td className="px-2"><div className="flex justify-end"><EditBtn label="Редагувати надходження" onClick={() => openEdit(r)} /><DeleteX label="Видалити надходження" onClick={async () => { await deleteRow('supplier_receipts', r.id); await reload() }} /></div></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>{totals.map((t) => (
                <tr key={t.label} className="border-t-2 border-ink"><td className={`${td} font-bold`}>{t.label}</td><td className={`${num} font-bold`}>{fmt(t.rows.reduce((a, r) => a + r.liters, 0))}</td><td colSpan={3} /></tr>
              ))}</tfoot>
            </table>
          </Scroll>
        )}
      </Card>
      {!editId && <Card title="Додати надходження">{form}</Card>}
    </div>
    {editId && <Modal title="Редагувати надходження" onClose={closeEdit}>{form}</Modal>}
    {adding === 'fuel' && period && (
      <NewFuelModal period={period} onClose={() => setAdding(null)} onAdded={async () => { await reloadRefs(); await reload(); setAdding(null) }} />
    )}
    {adding === 'material' && period && (
      <NewMaterialModal period={period} onClose={() => setAdding(null)} onAdded={async () => { await reloadRefs(); await reload(); setAdding(null) }} />
    )}
    </fieldset>
  )
}
