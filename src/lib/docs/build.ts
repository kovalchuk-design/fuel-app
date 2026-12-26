import { aggregateByFuel, buildVehicleFuelRows, fuelKgClosing, fuelKgUsed, round2, vehicleOdometers, receiptsForBalance, type MaterialRow, type VehicleFuelRow } from '../calc/index.ts'
import type { BalanceRow, FuelType, Period, PeriodFuelKg, PeriodVehicle, ReceiptRow, Vehicle, VehicleFuel, WaybillRow } from '../db.ts'
import { controlNumberText } from '../words.ts'
import { cell, withNumbers, type DCell, type DocModel, type Signature } from './model.ts'

export interface SignatoryDef { title: string; rank: string; name: string }
export interface DocSettings {
  unit_code: string
  supplier_unit_code: string
  explanation: string | null
  signatories: Record<string, SignatoryDef>
}
export interface ReportInput {
  period: Period
  vehicles: Vehicle[]
  fuels: FuelType[]
  vehicleFuels: VehicleFuel[]
  balances: BalanceRow[]
  periodVehicles: PeriodVehicle[]
  fuelKg: PeriodFuelKg[]
  receipts: ReceiptRow[]
  waybills: WaybillRow[]
  /** Мастила й рідини за цей звіт (друга сторінка Донесення). */
  materials: MaterialRow[]
  settings: DocSettings
}

const dmy = (iso: string, short = false) => {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${short ? y.slice(2) : y}`
}
const period = (p: Period, short = false) =>
  `з ${dmy(p.date_from, short)} по ${dmy(p.date_to, short)}${short ? '' : ' року'}${p.label ? ` (${p.label})` : ''}`
const n = (v: number | null | undefined) => (v == null ? '' : String(round2(v)).replace('.', ','))
const nz = (v: number) => (v === 0 ? '0' : n(v))

function computed(inp: ReportInput) {
  const rows = buildVehicleFuelRows(
    inp.balances.map((b) => ({ vehicleId: b.vehicle_id, fuelTypeId: b.fuel_type_id, opening: b.opening })),
    inp.waybills.map((w) => ({
      vehicleId: w.vehicle_id, fuelTypeId: w.fuel_type_id, litersUsed: w.liters_used, litersReceived: w.liters_received,
      odometerStart: w.odometer_start, odometerEnd: w.odometer_end,
    })),
  )
  const lubricants = new Set(inp.fuels.filter((f) => f.kind === 'lubricant').map((f) => f.id))
  const receipts = receiptsForBalance(lubricants, rows, inp.receipts.map((r) => ({ fuelTypeId: r.fuel_type_id, liters: r.liters })))
  return { rows, receipts, totals: aggregateByFuel(rows, receipts) }
}

const fOrder = (inp: ReportInput) => new Map(inp.fuels.map((f) => [f.id, f.sort]))
const fname = (inp: ReportInput, id: string) => inp.fuels.find((f) => f.id === id)?.name ?? id
/**
 * Рядки по одиниця×пальне у порядку документа. Показуються ВСІ дозволені пари машини, також із нулями
 * (потрібні для статистики), у порядку `position`; пара з даними поза довідником теж потрапляє в документ
 * (мастило, видане машині понад її довідник, без даних не показується).
 */
function orderedRows(inp: ReportInput, rows: VehicleFuelRow[]): VehicleFuelRow[] {
  const byPair = new Map(rows.map((r) => [`${r.vehicleId}|${r.fuelTypeId}`, r]))
  const fo = fOrder(inp)
  const out: VehicleFuelRow[] = []
  for (const v of [...inp.vehicles].sort((a, b) => a.seq - b.seq)) {
    const pairs = inp.vehicleFuels.filter((vf) => vf.vehicle_id === v.id)
      .sort((a, b) => (a.position - b.position) || (fo.get(a.fuel_type_id)! - fo.get(b.fuel_type_id)!))
      .map((vf) => vf.fuel_type_id)
    const extra = rows
      .filter((r) => r.vehicleId === v.id && !pairs.includes(r.fuelTypeId) && (r.opening || r.received || r.used || r.closing))
      .sort((a, b) => fo.get(a.fuelTypeId)! - fo.get(b.fuelTypeId)!)
      .map((r) => r.fuelTypeId)
    for (const f of [...pairs, ...extra]) {
      out.push(byPair.get(`${v.id}|${f}`) ?? { vehicleId: v.id, fuelTypeId: f, opening: 0, received: 0, used: 0, closing: 0, odometerStart: null, odometerEnd: null, km: null })
    }
  }
  return out
}

/** Спідометр належить машині: початок із періоду (або мін. із листів), кінець — макс. із листів. */
function odometers(inp: ReportInput): (vehicleId: string) => { start: number | null; end: number | null } {
  return vehicleOdometers(
    new Map(inp.periodVehicles.map((x) => [x.vehicle_id, x.odometer_open])),
    inp.waybills.map((w) => ({ vehicleId: w.vehicle_id, odometerStart: w.odometer_start, odometerEnd: w.odometer_end })),
  )
}

const sig = (s: SignatoryDef | undefined, heading?: string): Signature[] => (s ? [{ heading, ...s }] : [])

/** Розшифровка напрацювання техніки та витрати ПММ. */
export function buildRaspiska(inp: ReportInput): DocModel {
  const { rows, totals } = computed(inp)
  const list = orderedRows(inp, rows)
  const veh = new Map(inp.vehicles.map((v) => [v.id, v]))
  const odo = odometers(inp)
  const body: DCell[][] = []
  const span = new Map<string, number>()
  for (const r of list) span.set(r.vehicleId, (span.get(r.vehicleId) ?? 0) + 1)
  let prev = ''
  for (const r of list) {
    const v = veh.get(r.vehicleId)!
    const first = prev !== r.vehicleId
    prev = r.vehicleId
    const rs = span.get(v.id)!
    const o = odo(v.id)
    // Колонки, що стосуються машини, об'єднуються на всі її рядки пального і центруються.
    body.push([
      ...(first ? [cell(v.seq, { rowSpan: rs }), cell(v.name, { rowSpan: rs }), cell(v.military_number ?? '', { rowSpan: rs }),
        cell(n(o.start), { rowSpan: rs }), cell(n(o.end), { rowSpan: rs })] : []),
      cell(fname(inp, r.fuelTypeId)), cell(nz(r.opening)), cell(r.received ? n(r.received) : ''),
      cell(r.used ? n(r.used) : ''), cell(r.used ? n(r.used) : ''), cell(nz(r.closing)), cell(''), cell(''),
    ])
  }
  const fo = fOrder(inp)
  for (const t of [...totals].sort((a, b) => fo.get(a.fuelTypeId)! - fo.get(b.fuelTypeId)!)) {
    if (!(t.opening || t.received || t.used || t.closing)) continue
    body.push([
      cell(''), cell('ВСЬОГО', { bold: true }), cell(''), cell(''), cell(''), cell(fname(inp, t.fuelTypeId), { bold: true }),
      cell(nz(t.opening), { bold: true }), cell(t.received ? n(t.received) : '', { bold: true }),
      cell(t.used ? n(t.used) : '', { bold: true }), cell(t.used ? n(t.used) : '', { bold: true }), cell(nz(t.closing), { bold: true }), cell(''), cell(''),
    ])
  }
  const h = (t: string, o: Partial<DCell> = {}) => cell(t, { bold: true, align: 'center', ...o })
  const model: DocModel = {
    id: 'raspiska',
    fileName: `Розшифровка ${dmy(inp.period.date_from)}-${dmy(inp.period.date_to)}`,
    colWidths: [4.5, 10, 9.5, 6, 6, 19, 6.5, 6.5, 6.5, 8, 6.5, 6, 6.5],
    before: [
      { text: 'Розшифровка напрацювання техніки та витрати ПММ', align: 'center', bold: true, size: 13 },
      { text: `за військову частину ${inp.settings.unit_code} в період ${period(inp.period, true)}`, align: 'center', size: 11 },
    ],
    header: [
      [h('№ п/п', { rowSpan: 2 }), h('Марка автомобіля', { rowSpan: 2 }), h('Військовий номер', { rowSpan: 2 }), h('Показник спідометра', { colSpan: 2 }),
        h('Марка ПММ', { rowSpan: 2 }), h('Залишок на початок місяця', { rowSpan: 2 }), h('Отримано', { rowSpan: 2 }), h('Фактично використ.', { rowSpan: 2 }),
        h('Використано згідно норм', { rowSpan: 2 }), h('Залишок на кінець місяця', { rowSpan: 2 }), h('Економія', { rowSpan: 2 }), h('Примітка', { rowSpan: 2 })],
      [h('Початок місяця'), h('Кінець місяця')],
    ],
    body,
    bodyAlign: ['center', 'center', 'center', 'center', 'center', 'left', 'center', 'center', 'center', 'center', 'center', 'center', 'center'],
    after: [],
    signatures: sig(inp.settings.signatories.logistics),
  }
  model.header = withNumbers(model.header, model.colWidths.length)
  return model
}

/**
 * Відомість заміру: машини розбиті на секції за видом пального (А-80; А-95/А-92; дизель).
 * Після кожної секції йдуть підсумки («ВСЬОГО») по видах пального цієї секції. Мастила не входять (це відомість пального).
 */
export function buildVidomist(inp: ReportInput): DocModel {
  const { rows } = computed(inp)
  const byPair = new Map(rows.map((r) => [`${r.vehicleId}|${r.fuelTypeId}`, r]))
  const meas = new Map(inp.balances.map((b) => [`${b.vehicle_id}|${b.fuel_type_id}`, b.measured_closing]))
  const odo = odometers(inp)
  const lastNo = new Map<string, string>()
  for (const w of inp.waybills) if (w.number) lastNo.set(w.vehicle_id, w.number)
  const fuelById = new Map(inp.fuels.map((f) => [f.id, f]))
  const fo = fOrder(inp)

  type Key = 'a80' | 'a92_95' | 'diesel'
  const sections: { key: Key; match: (f: FuelType) => boolean; order: (a: FuelType, b: FuelType) => number }[] = [
    { key: 'a80', match: (f) => f.category === 'petrol' && f.name.startsWith('А-80'), order: (a, b) => a.sort - b.sort },
    // А-95 перед А-92, як у вихідній відомості
    { key: 'a92_95', match: (f) => f.category === 'petrol' && !f.name.startsWith('А-80'), order: (a, b) => Number(a.name.startsWith('А-95') ? 0 : 1) - Number(b.name.startsWith('А-95') ? 0 : 1) || a.sort - b.sort },
    { key: 'diesel', match: (f) => f.category === 'diesel', order: (a, b) => a.sort - b.sort },
  ]
  const homeOf = (f: FuelType) => sections.find((sec) => sec.match(f))

  const body: DCell[][] = []
  const sumByFuel = new Map<string, { calc: number; fact: number }>()
  const hasData = (r: VehicleFuelRow) => r.opening || r.received || r.used || r.closing
  let no = 0

  for (const sec of sections) {
    const vehicles = inp.vehicles.filter((v) => v.report_group === sec.key).sort((a, b) => a.seq - b.seq)
    if (!vehicles.length) continue
    for (const v of vehicles) {
      // Види пального секції (усі, з нулями) + будь-яка інша пара з рухом, щоб жоден залишок не зник із відомості.
      const own = inp.vehicleFuels.filter((vf) => vf.vehicle_id === v.id && fuelById.get(vf.fuel_type_id) && sec.match(fuelById.get(vf.fuel_type_id)!))
        .sort((a, b) => (a.position - b.position) || (fo.get(a.fuel_type_id)! - fo.get(b.fuel_type_id)!)).map((vf) => vf.fuel_type_id)
      const extra = rows.filter((r) => r.vehicleId === v.id && hasData(r) && !own.includes(r.fuelTypeId) && fuelById.get(r.fuelTypeId)?.kind === 'fuel').map((r) => r.fuelTypeId)
      const fuels = [...own, ...extra]
      if (!fuels.length) continue
      no++
      const rs = fuels.length
      const o = odo(v.id)
      fuels.forEach((fid, i) => {
        const r = byPair.get(`${v.id}|${fid}`) ?? { vehicleId: v.id, fuelTypeId: fid, opening: 0, received: 0, used: 0, closing: 0, odometerStart: null, odometerEnd: null, km: null }
        const fact = meas.get(`${v.id}|${fid}`) ?? r.closing
        const diff = round2(fact - r.closing)
        const sm = sumByFuel.get(fid) ?? { calc: 0, fact: 0 }
        sumByFuel.set(fid, { calc: round2(sm.calc + r.closing), fact: round2(sm.fact + fact) })
        const first = i === 0
        // Порядок колонок: № | Пальне | Марка | Тип | Номер | № листа | Рахується | Фактично | Надлишок | Нестача | Спідометр
        body.push([
          ...(first ? [cell(no, { rowSpan: rs })] : []),
          cell(fname(inp, fid)),
          ...(first ? [cell(v.name, { rowSpan: rs }), cell(v.vehicle_type ?? '', { rowSpan: rs }), cell(v.military_number ?? '', { rowSpan: rs }), cell(lastNo.get(v.id) ?? '', { rowSpan: rs })] : []),
          cell(nz(r.closing)), cell(nz(fact)), cell(diff > 0 ? n(diff) : '–'), cell(diff < 0 ? n(-diff) : '–'),
          ...(first ? [cell(n(o.end), { rowSpan: rs })] : []),
        ])
      })
    }
    // Підсумки секції: по кожному виду пального секції (з нулями), одразу під машинами цієї секції.
    const secFuels = inp.fuels.filter((f) => f.kind === 'fuel' && homeOf(f)?.key === sec.key).sort(sec.order)
    for (const f of secFuels) {
      const t = sumByFuel.get(f.id) ?? { calc: 0, fact: 0 }
      body.push([cell(''), cell(f.name, { bold: true }), cell('ВСЬОГО', { bold: true }), cell(''), cell(''), cell(''),
        cell(nz(t.calc), { bold: true }), cell(nz(t.fact), { bold: true }), cell(''), cell(''), cell('')])
    }
  }
  const h = (t: string, o: Partial<DCell> = {}) => cell(t, { bold: true, align: 'center', ...o })
  const model: DocModel = {
    id: 'vidomist',
    fileName: `Відомість заміру ${dmy(inp.period.date_to)}`,
    colWidths: [4, 21, 12, 8, 10, 8, 8, 8.5, 7.5, 8.5, 8],
    before: [
      { text: 'В І Д О М І С Т Ь', align: 'center', bold: true, size: 13 },
      { text: `заміру автомобільного пального поточного забезпечення в баках машин військової частини ${inp.settings.unit_code}`, align: 'center', size: 11 },
      { text: `за станом на ${dmy(inp.period.date_to)}${inp.period.label ? ` (${inp.period.label})` : ''}`, align: 'center', size: 11 },
    ],
    header: [
      [h('№ з/п'), h('Найменування пального'), h('Марка машини'), h('Тип машини'),
        h('Заводський (військовий) номер'), h('№ останнього шляхового листа'),
        h('Рахується за шляховим листом, літрів'), h('Фактично є в наявності, літрів'),
        h('Надлишок, літрів'), h('Невистачає, літрів'), h('Примітка (спідометр)')],
    ],
    body,
    bodyAlign: ['center', 'left', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'center'],
    after: [],
    signatures: sig(inp.settings.signatories.logistics),
  }
  model.header = withNumbers(model.header, model.colWidths.length)
  return model
}

/** Назви мастил і рідин так, як у вихідній формі; решта друкується як у довіднику. */
const MATERIAL_NAMES: Record<string, string> = {
  'Антифриз М-40': 'Антифриз М - 40', 'Тосол А-40': 'Тосол А - 40', 'Масло М10Г2К': 'М10Г2К', 'М6з10В': 'М6з 10В', 'Масло М6з10В': 'М6з 10В',
}

/** Порядок пального в Донесенні (як у формі): спершу А-80 ДЗ, потім А-80, бензини, дизель. */
const DON_ORDER = ['А-80 ДЗ', 'А-80', 'А-80 Євро 4 Е0', 'А-92 Євро 5 Е0', 'А-95 Євро 5 Е0', 'А-95 Євро 5 Е10', 'ДП-З Євро 5 В5', 'ДП-Л Євро 5 В5', 'ДП-Л Євро 5 В0', 'ДП-Л Євро 5 В0 (ДТ.Е К5 сорт Е)', 'ДП-Артика Євро 5 В0']
const donName = (name: string) => (name.startsWith('А-80') ? `Бензин ${name}` : name)

// Формати чисел як у формі: 151,0 / 516,70; у колонках деталізації цілі без «,0».
const dec = (v: number | null | undefined) => (v == null ? '' : Number.isInteger(v) ? `${v},0` : round2(v).toFixed(2).replace('.', ','))
const plain = (v: number | null | undefined) => (v == null ? '' : Number.isInteger(v) ? String(v) : round2(v).toFixed(2).replace('.', ','))
const fix2 = (v: number) => round2(v).toFixed(2).replace('.', ',')

/**
 * Донесення про наявність та проходження матеріальних засобів (Додаток 17): 24 колонки за вихідною формою.
 * Сторінка 1: пальне (по два рядки: л і кг), сторінка 2: мастила й рідини, «Контрольне число» в кінці таблиці.
 */
export function buildDonesennya(inp: ReportInput): DocModel {
  const { rows, totals } = computed(inp)
  const gen = new Set(inp.vehicles.filter((v) => v.is_generator).map((v) => v.id))
  // Вид, доданий із застосунку, стає після свого типу: бензин після бензинів, дизель у кінці.
  const afterPetrol = DON_ORDER.findIndex((name) => name.startsWith('ДП')) - 0.5
  const rank = (f: FuelType) => {
    const i = DON_ORDER.indexOf(f.name)
    return i >= 0 ? i : (f.category === 'petrol' ? afterPetrol : DON_ORDER.length) + f.sort / 1000
  }
  const kgByFuel = new Map(inp.fuelKg.map((k) => [k.fuel_type_id, k]))
  const body: DCell[][] = []
  let no = 0
  const blank = (n: number) => Array.from({ length: n }, () => cell(''))

  const list = totals.map((t) => ({ t, f: inp.fuels.find((x) => x.id === t.fuelTypeId)! }))
    .filter(({ t, f }) => f && f.kind === 'fuel' && (t.opening || t.received || t.used || t.closing))
    .sort((a, b) => rank(a.f) - rank(b.f))

  for (const { t, f } of list) {
    no++
    const byWaybill = round2(rows.filter((r) => r.fuelTypeId === f.id && !gen.has(r.vehicleId)).reduce((a, r) => a + r.used, 0))
    const byAgg = round2(t.used - byWaybill)
    const moved = t.received !== 0 || t.used !== 0
    const k = kgByFuel.get(f.id)
    const recs = inp.receipts.filter((r) => r.fuel_type_id === f.id && r.kg != null)
    const recKg = recs.length ? round2(recs.reduce((a, r) => a + (r.kg ?? 0), 0)) : null
    const kgIn = { open: k?.kg_open ?? null, received: recKg, usedWaybills: k?.kg_used_waybills ?? null, usedAggregates: k?.kg_used_aggregates ?? null, moved }
    const kgUsed = fuelKgUsed(kgIn)
    const kgClose = fuelKgClosing(kgIn)
    // Колонки 5…24 для рядка «л»: 5 | 6 початок | 7 з складу | 8 | 9 | 10 усього прибуло | 11 сума | 12 шляхові | 13 | 14 агрегати | 15 | 16 усього вибуло | 17 сума | 18 кінець | 19…24
    const row = (open: string, recv: string, recvTot: string, wb: string, agg: string, used: string, close: string): DCell[] => [
      cell(''), cell(open), cell(recv), cell(''), cell(''), cell(recvTot), cell(''), cell(wb), cell(''), cell(agg), cell(''), cell(used), cell(''), cell(close), ...blank(6),
    ]
    body.push([cell(no, { rowSpan: 2 }), cell(donName(f.name), { rowSpan: 2, align: 'left' }), cell('', { rowSpan: 2 }), cell('л'),
      ...row(dec(t.opening), t.received > 0 ? plain(t.received) : '', t.received > 0 ? dec(t.received) : '', byWaybill > 0 ? plain(byWaybill) : '', byAgg > 0 ? dec(byAgg) : '', t.used > 0 ? dec(t.used) : '', dec(t.closing))])
    body.push([cell('кг'),
      ...row(dec(kgIn.open), plain(recKg), dec(recKg), plain(kgIn.usedWaybills), dec(kgIn.usedAggregates), dec(kgUsed), dec(kgClose))])
  }

  // Сторінка 2: мастила й рідини. Друкуються всі позиції звіту, також із нулями.
  inp.materials.forEach((m, i) => {
    const n = list.length + 1 + i
    const full = fname(inp, m.fuelTypeId)
    const mat = (open: number | null, received: number | null, used: number | null, close: number | null) => [
      cell(''), cell(open == null ? '' : fix2(open)), cell(received ? plain(received) : ''), cell(''), cell(''), cell(received ? dec(received) : '0,0'), cell(''),
      cell(used ? plain(used) : ''), cell(''), cell(''), cell(''), cell(used ? dec(used) : '0,0'), cell(''), cell(close == null ? '' : fix2(close)), ...blank(6),
    ]
    body.push([cell(n, { rowSpan: 2 }), cell(MATERIAL_NAMES[full] ?? full, { rowSpan: 2, align: 'left' }), cell('', { rowSpan: 2 }), cell('л'), ...mat(m.openL, m.receivedL, m.usedL, m.closeL)])
    body.push([cell('кг'), ...mat(m.openKg, m.receivedKg, m.usedKg, m.closeKg)])
  })
  const totalNo = list.length + inp.materials.length
  body.push([cell('Контрольне число', { colSpan: 2, align: 'left' }), cell(controlNumberText(totalNo), { colSpan: 22, align: 'left' })])

  const s = inp.settings.signatories
  const v = (t: string, o: Partial<DCell> = {}) => cell(t, { bold: true, align: 'center', vertical: true, ...o })
  const hh = (t: string, o: Partial<DCell> = {}) => cell(t, { bold: true, align: 'center', ...o })
  const info = (t: string, span: number, o: Partial<DCell> = {}) => cell(t, { colSpan: span, ...o })
  const model: DocModel = {
    id: 'donesennya',
    fileName: `Донесення ${dmy(inp.period.date_from)}-${dmy(inp.period.date_to)}`,
    fontSize: 8,
    verticalHeaderHeight: 108,
    // 24 колонки: №, найменування, код, од., (5), початок, прибуло (7–11), вибуло (12–17), кінець, норма, економія, перевитрата, ремонт, не вистачає, контрольне
    colWidths: [3.4, 21, 3.4, 3.2, 1.6, 5.6, 4.6, 1.8, 1.8, 4.8, 3.6, 5, 2.5, 5.2, 2.5, 4.8, 3.6, 5.6, 5.4, 4.6, 5.2, 4.8, 4.6, 5],
    before: [
      { text: 'Додаток 17', align: 'right', size: 9 },
      { text: 'до Інструкції з обліку військового майна у Збройних Силах України (пункт 13 розділу ІV)', align: 'right', size: 9 },
      { text: 'Д О Н Е С Е Н Н Я   №', align: 'center', bold: true, size: 13 },
      { text: 'про наявність та проходження матеріальних засобів', align: 'center', size: 11 },
      { text: `за в/ч ${inp.settings.unit_code} в період ${period(inp.period)}`, align: 'center', size: 11 },
    ],
    infoRows: [
      [info('Ознака інформації', 2), info('Реєстраційний №', 4), info('№ аркуша', 3), info('Код документа', 2), info('№ документа', 2), info('Дата документа', 2),
        info('Підстава (мета) операції', 2), info('Кому (служба, орган управління)', 3), info('Від кого', 4)],
      [info('.000', 2), info('.001', 4), info('.002', 3), info('.003', 2), info('.005', 2), info('.032', 2), info('.045', 2), info('.046', 3), info('підрозділ', 2), info('служба', 2)],
      [info('-', 2), info('', 4), info('', 3), info('-', 2), info('', 2), info('', 2), info('списання', 2),
        info(`ФЕС, ПММ (військова частина ${inp.settings.supplier_unit_code})`, 3), info(`в/ч ${inp.settings.unit_code}`, 2), info('ПММ', 2)],
    ],
    header: [
      [hh('№ з/п', { rowSpan: 2 }), hh('Найменування військового майна', { rowSpan: 2 }), v('Код номенклатури', { rowSpan: 2 }), v('Одиниця виміру', { rowSpan: 2 }), v('', { rowSpan: 2 }),
        v(`Становить на ${dmy(inp.period.date_from)}`, { rowSpan: 2 }), hh('Прибуло', { colSpan: 5 }), hh('Вибуло', { colSpan: 6 }),
        v(`Становить на ${dmy(inp.period.date_to)}`, { rowSpan: 2 }), v('Належить використати за нормою', { rowSpan: 2 }), v('Економія', { rowSpan: 2 }), v('Перевитрата', { rowSpan: 2 }),
        v('Потребує ремонту', { rowSpan: 2 }), v('Не вистачає', { rowSpan: 2 }), v('Контрольне число', { rowSpan: 2 })],
      [v(`Зі складу частини в/ч ${inp.settings.supplier_unit_code}`), v(''), v(''), v('Усього'), v('Сума, грн.'),
        v('Витрата по шляхових листах'), v(''), v('Витрата по робочих листах агрегата'), v(''), v('Усього'), v('Сума, грн.')],
    ],
    body,
    bodyAlign: Array.from({ length: 24 }, (_, i) => (i === 1 ? 'left' : 'center')),
    after: [{ text: `Пояснення  ${inp.settings.explanation ?? ''}`, align: 'left', size: 9 }],
    signCaption: '(посада, військове звання, підпис, прізвище)',
    signatures: [...sig(s.commander), ...sig(s.supply), ...sig(s.logistics), ...sig(s.pmm, 'ПОГОДЖЕНО:')],
  }
  model.header = withNumbers(model.header, model.colWidths.length)
  return model
}

export const buildAll = (inp: ReportInput) => [buildVidomist(inp), buildRaspiska(inp), buildDonesennya(inp)]
