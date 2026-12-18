import { describe, expect, it } from 'vitest'
import { evaluatePlayer, expulsionsByPlayer, hasAnyRule, normalizeRules } from '../eligibility'
import type { EligContext, EligMatch } from '../eligibility'

// Mejoras · B7 — Elegibilidad para playoffs.

const M = (id: number, date: string, status = 'Terminado', type = 'Regular', l = 1, v = 2): EligMatch =>
  ({ id, date, hour: '10:00', status, type, local_team_id: l, visit_team_id: v })

const season = [
  M(1, '2027-01-10'), M(2, '2027-01-17'), M(3, '2027-01-24'), M(4, '2027-01-31', 'Pendiente'), M(5, '2027-02-07', 'Pendiente'),
  M(9, '2027-02-21', 'Pendiente', 'Semifinal')
]
const present = (...ids: number[]) => ids.map(match_id => ({ match_id, player_id: 7, present: true }))
const ctx = (over: Partial<EligContext> = {}): EligContext => ({
  rules: normalizeRules({ minGames: { on: true, n: 3 } }),
  matches: season,
  attendance: [],
  expulsions: new Map(),
  pardons: new Set(),
  ...over
})
const P = { id: 7, name: 'Luis', created_at: '2027-01-05T18:00:00Z' }

describe('normalizeRules', () => {
  it('sin nada: todo apagado', () => {
    const r = normalizeRules(null)
    expect(hasAnyRule(r)).toBe(false)
  })
  it('fecha límite sin fecha válida queda apagada; números acotados', () => {
    const r = normalizeRules({ deadline: { on: true, date: 'mañana' }, minGames: { on: true, n: 999 }, suspension: { on: true, n: 0 } })
    expect(r.deadline.on).toBe(false)
    expect(r.minGames.n).toBe(50)
    expect(r.suspension.n).toBe(1)
  })
})

describe('mínimo de partidos', () => {
  it('cumple con 3 de 3', () => {
    expect(evaluatePlayer(ctx({ attendance: present(1, 2, 3) }), P, 1).status).toBe('ok')
  })
  it('en riesgo si aún le alcanzan las jornadas que faltan', () => {
    const e = evaluatePlayer(ctx({ attendance: present(1) }), P, 1)
    expect(e.status).toBe('risk')
    expect(e.remaining).toBe(2)
    expect(e.reasons[0]).toBe('le faltan 2')
  })
  it('no elegible si ya no le alcanza', () => {
    const rules = normalizeRules({ minGames: { on: true, n: 5 } })
    expect(evaluatePlayer(ctx({ rules, attendance: present(1, 2) }), P, 1).status).toBe('out')
  })
  it('para un partido concreto ya no hay "en riesgo"', () => {
    expect(evaluatePlayer(ctx({ attendance: present(1) }), P, 1, 9).status).toBe('out')
  })
  it('playoffs y amistosos no cuentan', () => {
    const matches = [...season, M(20, '2027-01-12', 'Terminado', 'Scrimmage'), M(21, '2027-02-21', 'Terminado', 'Semifinal')]
    const e = evaluatePlayer(ctx({ matches, attendance: present(1, 20, 21) }), P, 1)
    expect(e.played).toBe(1)
  })
})

describe('fecha límite', () => {
  const rules = normalizeRules({ deadline: { on: true, date: '2027-01-31' } })
  it('alta a tiempo (o sin fecha) cumple', () => {
    expect(evaluatePlayer(ctx({ rules }), P, 1).status).toBe('ok')
    expect(evaluatePlayer(ctx({ rules }), { id: 7, created_at: null }, 1).status).toBe('ok')
  })
  it('se compara en hora de México (1 feb 02:00 UTC = 31 ene)', () => {
    expect(evaluatePlayer(ctx({ rules }), { id: 7, created_at: '2027-02-01T02:00:00Z' }, 1).status).toBe('ok')
    expect(evaluatePlayer(ctx({ rules }), { id: 7, created_at: '2027-02-02T18:00:00Z' }, 1).status).toBe('out')
  })
})

describe('suspensión', () => {
  const rules = normalizeRules({ suspension: { on: true, n: 1 } })
  const expelledIn3 = expulsionsByPlayer([{ match_id: 3, player_id: 7, kind: 'expulsion' }])

  it('dos amonestaciones en el mismo partido cuentan como expulsión', () => {
    const map = expulsionsByPlayer([
      { match_id: 3, player_id: 7, kind: 'amonestacion' },
      { match_id: 3, player_id: 7, kind: 'amonestacion' },
      { match_id: 2, player_id: 8, kind: 'amonestacion' }
    ])
    expect(map.get('7')).toEqual(['3'])
    expect(map.has('8')).toBe(false)
  })
  it('suspendido hasta que su equipo juegue el siguiente partido', () => {
    const e = evaluatePlayer(ctx({ rules, expulsions: expelledIn3 }), P, 1)
    expect(e.status).toBe('out')
    expect(e.suspension).toEqual({ matchId: '3', left: 1 })
    const served = season.map(m => (m.id === 4 ? { ...m, status: 'Terminado' } : m))
    expect(evaluatePlayer(ctx({ rules, matches: served, expulsions: expelledIn3 }), P, 1).status).toBe('ok')
  })
  it('para un partido: solo los N siguientes a la expulsión', () => {
    expect(evaluatePlayer(ctx({ rules, expulsions: expelledIn3 }), P, 1, 4).status).toBe('out')
    expect(evaluatePlayer(ctx({ rules, expulsions: expelledIn3 }), P, 1, 9).status).toBe('ok')
  })
  it('perdonada no cuenta', () => {
    const e = evaluatePlayer(ctx({ rules, expulsions: expelledIn3, pardons: new Set(['3:7']) }), P, 1)
    expect(e.status).toBe('ok')
  })
})
