import { describe, expect, it } from 'vitest'

import { disciplineByPlayer, disciplineTotals, sanctionText } from '../discipline'
import type { Sanction } from '../discipline'

const s = (id: number, player: number, kind: Sanction['kind'], match = 1): Sanction => ({ id, match_id: match, player_id: player, kind, reason: 'antideportiva' })

describe('disciplina', () => {
  it('dos amonestaciones en el partido = expulsión', () => {
    const r = disciplineByPlayer([s(1, 7, 'amonestacion'), s(2, 7, 'amonestacion'), s(3, 9, 'amonestacion')])
    expect(r[7]).toEqual({ warnings: 2, expelled: true, byDoubleWarning: true })
    expect(r[9]).toEqual({ warnings: 1, expelled: false, byDoubleWarning: false })
  })

  it('expulsión directa', () => {
    expect(disciplineByPlayer([s(1, 7, 'expulsion')])[7]).toEqual({ warnings: 0, expelled: true, byDoubleWarning: false })
  })

  it('totales por temporada cuentan una expulsión por partido', () => {
    const t = disciplineTotals([
      s(1, 7, 'amonestacion', 1), s(2, 7, 'amonestacion', 1),
      s(3, 7, 'amonestacion', 2),
      s(4, 7, 'expulsion', 3), s(5, 7, 'amonestacion', 3)
    ])
    expect(t).toEqual({ warnings: 4, expulsions: 2 })
  })

  it('texto', () => {
    expect(sanctionText({ kind: 'expulsion', reason: 'agresion', note: 'empujó al árbitro' })).toBe('Expulsión · Agresión · empujó al árbitro')
    expect(sanctionText({ kind: 'amonestacion', reason: 'otro', note: null })).toBe('Amonestación · Otro')
  })
})
