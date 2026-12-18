import { describe, expect, it } from 'vitest'

import { powerRanking } from '../powerRanking'

const T = (id: number) => ({ id, name: `E${id}` })
let n = 0
const M = (date: string, l: number, v: number, lp: number, vp: number, status = 'Terminado') =>
  ({ id: ++n, date, hour: '10:00', status, local_team_id: l, visit_team_id: v, local_points: lp, visit_points: vp })

describe('powerRanking', () => {
  const teams = [T(1), T(2), T(3), T(4)]

  it('ordena por puntaje y deja fuera a quien no ha jugado', () => {
    const r = powerRanking([M('2026-01-01', 1, 2, 30, 6), M('2026-01-01', 3, 4, 14, 12)], [...teams, T(5)])
    expect(r.map(x => x.id)).toEqual([1, 3, 4, 2])
    expect(r.find(x => x.id === 5)).toBeUndefined()
    expect(r[0]).toMatchObject({ rank: 1, g: 1, pj: 1, form: ['G'], move: null })
  })

  it('una paliza pesa más que ganar por poco, y la fuerza de rivales cuenta', () => {
    const r = powerRanking([M('2026-01-01', 1, 2, 40, 0), M('2026-01-01', 3, 4, 7, 6)], teams)
    expect(r[0].score).toBeGreaterThan(r[1].score)
  })

  it('flechas contra la jornada anterior', () => {
    const matches = [
      M('2026-01-01', 1, 2, 30, 0), M('2026-01-01', 3, 4, 7, 6),
      M('2026-01-08', 4, 1, 28, 0), M('2026-01-08', 2, 3, 21, 0)
    ]
    const r = powerRanking(matches, teams)
    const move = Object.fromEntries(r.map(x => [x.id, x.move]))
    // Antes: 1,3,4,2. El 1 y el 3 perdieron por mucho; el 4 y el 2 suben.
    expect(move[1]).toBeLessThan(0)
    expect(move[4]).toBeGreaterThan(0)
    expect(r.reduce((s, x) => s + (x.move || 0), 0)).toBe(0)
  })

  it('ignora partidos sin terminar', () => {
    const r = powerRanking([M('2026-01-01', 1, 2, 30, 6, 'Pendiente')], teams)
    expect(r).toEqual([])
  })

  it('empates cuentan medio', () => {
    const r = powerRanking([M('2026-01-01', 1, 2, 7, 7)], teams)
    expect(r[0].winPct).toBe(0.5)
    expect(r[0].form).toEqual(['E'])
  })
})
