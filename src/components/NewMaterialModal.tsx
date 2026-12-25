import { useState, type FormEvent } from 'react'
import { addMaterial, type Period } from '../lib/db.ts'
import { monthName } from '../lib/months.ts'
import { Button, ErrorText, Field, Modal } from './ui.tsx'

/** Нове мастило чи рідина разом із першим надходженням у поточному звіті. */
export default function NewMaterialModal({ period, onClose, onAdded }: { period: Period; onClose: () => void; onAdded: () => void | Promise<void> }) {
  const [name, setName] = useState('')
  const [liters, setLiters] = useState('')
  const [kg, setKg] = useState('')
  const [doc, setDoc] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      await addMaterial({ periodId: period.id, name, liters: Number(liters), kg: kg ? Number(kg) : null, docRef: doc || null })
      await onAdded()
    } catch (x) { setErr((x as Error).message); setBusy(false) }
  }

  return (
    <Modal title="Нове мастило чи рідина" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <p className="text-sm text-muted">
          З'явиться у звіті за {monthName(period.report_month)} {period.report_year} і в наступних. Перший об'єм запишеться як надходження.
        </p>
        <Field label="Назва" hint="Так, як має бути в Донесенні" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Перший об'єм, л" type="number" step="0.01" min="0.01" required value={liters} onChange={(e) => setLiters(e.target.value)} />
          <Field label="кг" hint="Необов'язково" type="number" step="0.01" min="0" value={kg} onChange={(e) => setKg(e.target.value)} />
        </div>
        <Field label="№ роздавальної відомості" value={doc} onChange={(e) => setDoc(e.target.value)} />
        {err && <ErrorText>{err}</ErrorText>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Скасувати</Button>
          <Button disabled={busy}>Додати</Button>
        </div>
      </form>
    </Modal>
  )
}
