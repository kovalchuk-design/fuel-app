import { useState, type FormEvent } from 'react'
import { addFuelType, type Period } from '../lib/db.ts'
import { monthName } from '../lib/months.ts'
import { Button, ErrorText, Field, inputCls, Modal } from './ui.tsx'

/** Новий вид пального разом із першим надходженням у поточному звіті. */
export default function NewFuelModal({ period, onClose, onAdded }: { period: Period; onClose: () => void; onAdded: () => void | Promise<void> }) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [liters, setLiters] = useState('')
  const [kg, setKg] = useState('')
  const [doc, setDoc] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      await addFuelType({ periodId: period.id, name, category: category as 'petrol' | 'diesel', liters: Number(liters), kg: kg ? Number(kg) : null, docRef: doc || null })
      await onAdded()
    } catch (x) { setErr((x as Error).message); setBusy(false) }
  }

  return (
    <Modal title="Новий вид пального" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <p className="text-sm text-muted">
          З'явиться у звіті за {monthName(period.report_month)} {period.report_year} і в наступних. Перший об'єм запишеться як надходження від постачальника.
        </p>
        <Field label="Назва" hint="Так, як має бути в документах, наприклад «ДП-З Євро 6»" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <label className="flex flex-col gap-1 text-sm font-semibold">Тип
          <select required className={`${inputCls} font-normal`} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Оберіть</option>
            <option value="petrol">Бензин (усім бензиновим машинам)</option>
            <option value="diesel">Дизельне пальне (усім дизельним машинам і генераторам)</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Перший об'єм, л" type="number" step="0.01" min="0.01" required value={liters} onChange={(e) => setLiters(e.target.value)} />
          <Field label="кг" hint="Необов'язково" type="number" step="0.01" min="0" value={kg} onChange={(e) => setKg(e.target.value)} />
        </div>
        <Field label="№ роздавальної відомості" value={doc} onChange={(e) => setDoc(e.target.value)} />
        {err && <ErrorText>{err}</ErrorText>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Скасувати</Button>
          <Button disabled={busy}>Додати пальне</Button>
        </div>
      </form>
    </Modal>
  )
}
