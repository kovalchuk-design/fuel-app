import { describe, expect, it } from 'vitest'
import { fuelKgClosing, fuelKgUsed } from './kg.ts'

const base = { open: null, received: null, usedWaybills: null, usedAggregates: null, moved: false }

describe('кг: залишок на кінець (за зразком Донесення, жовтень)', () => {
  it('А-80 ДЗ: 118 + 216 − 246 = 88', () => expect(fuelKgClosing({ ...base, open: 118, received: 216, usedWaybills: 246, moved: true })).toBe(88))
  it('ДП-Л В5: 169 + 727 − 610 = 286', () => expect(fuelKgClosing({ ...base, open: 169, received: 727, usedWaybills: 610, moved: true })).toBe(286))
  it('ДП-Л В0: 1279 + 249 − (351 + 99) = 1078 (листи й агрегати)', () => {
    const k = { ...base, open: 1279, received: 249, usedWaybills: 351, usedAggregates: 99, moved: true }
    expect(fuelKgUsed(k)).toBe(450)
    expect(fuelKgClosing(k)).toBe(1078)
  })
  it('без руху: залишок = початку (А-80 22, ДП-З 1483, Артика 792)', () => {
    expect(fuelKgClosing({ ...base, open: 22 })).toBe(22)
    expect(fuelKgClosing({ ...base, open: 792 })).toBe(792)
  })
  it('з рухом, але кг витрати не введено — невідомо (null), а не помилкове число', () => {
    expect(fuelKgClosing({ ...base, open: 35, received: 122, moved: true })).toBeNull()
  })
  it('початок кг не задано — null; витрата лише по агрегатах рахується', () => {
    expect(fuelKgClosing({ ...base, received: 10, usedWaybills: 5, moved: true })).toBeNull()
    expect(fuelKgClosing({ ...base, open: 100, usedAggregates: 40, moved: true })).toBe(60)
  })
})
