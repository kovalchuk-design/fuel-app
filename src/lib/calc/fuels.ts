export interface FuelSince { id: string; since_year?: number | null; since_month?: number | null }

/** Довідники для звіту за місяць: види пального, додані пізніше, у ньому не існують (ні у виборі, ні в документах). */
export function refsForPeriod<F extends FuelSince, P extends { fuel_type_id: string }, R extends { fuels: F[]; vehicleFuels: P[] }>(
  refs: R, year: number, month: number,
): R {
  const fuels = refs.fuels.filter((f) => f.since_year == null || f.since_year * 12 + (f.since_month ?? 1) <= year * 12 + month)
  const ids = new Set(fuels.map((f) => f.id))
  return { ...refs, fuels, vehicleFuels: refs.vehicleFuels.filter((vf) => ids.has(vf.fuel_type_id)) }
}
