import { describe, expect, it } from 'vitest'

import { playoffRace, raceMessage } from '../playoffRace'

const T = (id: number, division_id: number | null = null) => ({ id, division_id })
const done = (l: number, v: number, lp: number, vp: number) => ({ status: 'Terminado', local_team_id: l, visit_team_id: v, local_points: lp, visit_points: vp })
const todo = (l: number, v: number) => ({ status: 'Pendiente', local_team_id: l, visit_team_id: v, local_points: null, visit_points: null })

describe('playoffRace', () => {
  const teams = [T(1), T(2), T(3), T(4)]

  it('sin lugares configurados no calcula nada', () => {
    expect(playoffRace([], teams, null)).toEqual({})
  })

  it('clasificado y eliminado cuando ya no hay remedio', () => {
    // 1 y 2 ganaron todo; queda un partido 3 vs 4. Clasifican 2.
    const matches = [done(1, 3, 20, 0), done(2, 4, 20, 0), done(1, 4, 20, 0), done(2, 3, 20, 0), todo(3, 4)]
    const r = playoffRace(matches, teams, 2)
    expect(r['1'].status).toBe('clasificado')
    expect(r['2'].status).toBe('clasificado')
    expect(r['3'].status).toBe('eliminado')
    expect(r['4'].probability).toBe(0)
  })

  it('victorias para asegurar y probabilidad', () => {
    // Todos 0 puntos, cada uno juega 3 (todos contra todos). Clasifican 2.
    const matches = [todo(1, 2), todo(3, 4), todo(1, 3), todo(2, 4), todo(1, 4), todo(2, 3)]
    const r = playoffRace(matches, teams, 2)
    Object.values(r).forEach(x => {
      expect(x.status).toBe('en-carrera')
      expect(x.remaining).toBe(3)
      expect(x.winsToClinch).toBe(3) // con 2 de 3 puede empatar en puntos con otros dos
      expect(x.probability).toBeCloseTo(0.5, 5)
    })
    expect(raceMessage(r['1'])).toBe('Clasifica seguro si gana sus 3 partidos restantes.')
  })

  it('se calcula por división', () => {
    const t = [T(1, 10), T(2, 10), T(3, 20), T(4, 20)]
    const r = playoffRace([done(1, 2, 7, 0), done(3, 4, 7, 0)], t, 1)
    expect(r['1'].status).toBe('clasificado')
    expect(r['3'].status).toBe('clasificado')
    expect(r['2'].status).toBe('eliminado')
  })

  it('si hay menos equipos que lugares, todos clasifican', () => {
    const r = playoffRace([todo(1, 2)], [T(1), T(2)], 4)
    expect(r['1'].status).toBe('clasificado')
  })

  it('muchos partidos: usa simulación y cotas seguras', () => {
    const many = Array.from({ length: 10 }, (_, i) => T(i + 1))
    const games = []
    for (let a = 1; a <= 10; a++) for (let b = a + 1; b <= 10; b++) games.push(todo(a, b))
    const r = playoffRace(games, many, 4)
    expect(r['1'].exact).toBe(false)
    expect(r['1'].status).toBe('en-carrera')
    expect(r['1'].probability).toBeGreaterThan(0.25)
    expect(r['1'].probability).toBeLessThan(0.55)
  })
})
