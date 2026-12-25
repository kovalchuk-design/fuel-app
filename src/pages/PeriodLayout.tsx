import { NavLink, Outlet, useLocation, useParams } from 'react-router'
import { RefsScope, useRefs } from '../auth/Refs.tsx'
import { fmtDate } from '../components/ui.tsx'
import { refsForPeriod } from '../lib/calc/index.ts'
import { monthName } from '../lib/months.ts'
import { useAsync } from '../hooks/useAsync.ts'
import { getPeriod, listReceipts, listWaybills, loadCarryCheck } from '../lib/db.ts'

export default function PeriodLayout() {
  const { id = '' } = useParams()
  const { pathname } = useLocation()
  const refs = useRefs()
  const { data, error, reload: refreshPeriod } = useAsync(() => getPeriod(id), [id])
  // Лічильники оновлюються при переході між кроками.
  const { data: counts } = useAsync(async () => ({ r: (await listReceipts(id)).length, w: (await listWaybills(id)).length }), [id, pathname])
  const { data: carry, reload: refreshCarry } = useAsync(() => loadCarryCheck(id), [id, pathname])
  if (error) return <p className="text-danger">{error}</p>
  if (!data) return <p className="text-muted">Завантаження…</p>

  const steps: [string, string, number | null][] = [
    ['balances', 'Залишки на початок', null],
    ['receipts', 'Надходження', counts?.r ?? null],
    ['waybills', 'Шляхові листи', counts?.w ?? null],
    ['materials', 'Мастила й рідини', null],
    ['reconcile', 'Звірка і документи', null],
  ]
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold">{monthName(data.report_month).charAt(0).toUpperCase() + monthName(data.report_month).slice(1)} {data.report_year}</h1>
        <p className="font-mono text-sm tabular-nums text-muted">{fmtDate(data.date_from)} – {fmtDate(data.date_to)}</p>
      </div>
      {data.status === 'closed' && (
        <div role="status" className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3 text-sm">
          <strong className="text-accent">Місяць закрито.</strong> Дані лише для перегляду; документи можна завантажувати. Щоб змінити, відкрийте звіт знову на кроці «Звірка і документи».
        </div>
      )}
      <nav aria-label="Кроки періоду" className="flex gap-1 overflow-x-auto border-b border-line pb-px">
        {steps.map(([to, label, count], i) => (
          <NavLink key={to} to={to} className={({ isActive }) =>
            `-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${isActive ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {({ isActive }) => (
              <>
                <span className={`grid size-5 place-items-center rounded-full text-xs ${isActive ? 'bg-accent text-white' : 'bg-stripe text-muted'}`}>{i + 1}</span>
                {label}
                {count != null && count > 0 && <span className="rounded-full bg-accent-soft px-1.5 font-mono text-xs text-accent">{count}</span>}
                {to === 'balances' && (carry?.mismatches.length ?? 0) > 0 && (
                  <span title="Початок не збігається із закриттям попереднього звіту" className="rounded-full bg-warn-soft px-1.5 font-mono text-xs font-semibold text-warn">⚠ {carry!.mismatches.length}</span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <RefsScope value={refsForPeriod(refs, data.report_year, data.report_month)}>
        <Outlet context={{ period: data, refreshCarry, refreshPeriod }} />
      </RefsScope>
    </div>
  )
}
