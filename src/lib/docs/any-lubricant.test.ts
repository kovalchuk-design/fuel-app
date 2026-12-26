import { describe, expect, it } from 'vitest'
import { buildRaspiska } from './build.ts'
import { octoberFixture } from './fixture.ts'

const oil = { id: 'oil-x', name: 'Масло тестове', category: 'lubricant', kind: 'lubricant', sort: 999 }

describe('мастило поза довідником машини', () => {
  const rowsWith = (extra: Partial<ReturnType<typeof octoberFixture>>) => {
    const base = octoberFixture()
    const inp = { ...base, fuels: [...base.fuels, oil] as typeof base.fuels, ...extra }
    return buildRaspiska(inp).body.filter((r) => r.some((c) => c.text === oil.name))
  }

  it('з нульовим залишком у документ не потрапляє', () => {
    const f = octoberFixture()
    const balances = [...f.balances, { ...f.balances[0]!, fuel_type_id: oil.id, opening: 0, measured_closing: null }]
    expect(rowsWith({ balances })).toHaveLength(0)
  })

  it('зі шляховим листом показується в машини і в підсумку', () => {
    const f = octoberFixture()
    const waybills = [...f.waybills, { ...f.waybills[0]!, id: 'w-oil', fuel_type_id: oil.id, liters_received: 4, liters_used: 3, odometer_start: null, odometer_end: null }]
    expect(rowsWith({ waybills })).toHaveLength(2)
  })
})
