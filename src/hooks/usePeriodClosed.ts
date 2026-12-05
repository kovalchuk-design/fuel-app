import { useOutletContext } from 'react-router'
import type { Period } from '../lib/db.ts'

export interface PeriodCtx { period: Period; refreshCarry?: () => void; refreshPeriod?: () => void }

/** Закритий звіт — лише для читання: сторінки вводу блокують поля через <fieldset disabled>. */
export function usePeriodCtx(): PeriodCtx | null {
  return useOutletContext<PeriodCtx | null>()
}
export const usePeriodClosed = () => usePeriodCtx()?.period.status === 'closed'
