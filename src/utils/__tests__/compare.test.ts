import { describe, expect, it } from 'vitest'
import { barShare, comparePlayers, compareTeams, edgeOf, headToHead, recentForm, tally } from '../compare'

// Mejoras · A7 — Comparador.

let n = 1
const g = (l: string, lp: number, v: string, vp: number, extra: Record<string, unknown> = {}) => ({
  id: n++, status: 'Terminado', type: 'Regular', date: `2026-0${Math.min(9, n)}-01`,
  local_team: { id: l, name: l }, visit_team: { id: v, name: v }, local_points: lp, visit_points: vp, ...extra
})
const labels = { touchdown: 'TD', touchdown_pass: 'Pase TD', sacks: 'Sacks', interceptions: 'Int' }
const KEYS = ['touchdown', 'touchdown_pass', 'sacks', 'interceptions']

describe('edgeOf / barShare / tally', () => {
  it('más es mejor y menos es mejor', () => {
    expect(edgeOf({ a: 3, b: 1, better: 'high' })).toBe('a')
    expect(edgeOf({ a: 3, b: 1, better: 'low' })).toBe('b')
    expect(edgeOf({ a: 2, b: 2, better: 'high' })).toBeNull()
  })
  it('barras: el mejor llena la barra', () => {
    expect(barShare({ a: 10, b: 5, better: 'high' })).toEqual([1, 0.5])
    expect(barShare({ a: 1, b: 4, better: 'low' })).toEqual([1, 0.25])
    expect(barShare({ a: 0, b: 0, better: 'high' })).toEqual([0, 0])
    expect(barShare({ a: 0, b: 7, better: 'low' })).toEqual([1, 0.15])
  })
  it('cuenta renglones ganados', () => {
    expect(tally([
      { key: '1', label: '', a: 2, b: 1, better: 'high' },
      { key: '2', label: '', a: 2, b: 1, better: 'low' },
      { key: '3', label: '', a: 1, b: 1, better: 'high' }
    ])).toEqual({ a: 1, b: 1 })
  })
})

describe('recentForm y headToHead', () => {
  const matches = [
    g('A', 7, 'B', 0, { date: '2026-01-01' }),
    g('B', 14, 'A', 7, { date: '2026-01-08' }),
    g('A', 7, 'C', 7, { date: '2026-01-15' }),
    g('A', 0, 'B', 0, { date: '2026-01-22', type: 'Scrimmage' }),
    g('A', 0, 'B', 0, { date: '2026-02-01', status: 'Pendiente' })
  ]
  it('racha en orden, sin scrimmages ni pendientes', () => {
    expect(recentForm('A', matches)).toEqual(['G', 'P', 'E'])
    expect(recentForm('A', matches, 2)).toEqual(['P', 'E'])
  })
  it('balance entre ellos y próximo partido', () => {
    const h = headToHead('A', 'B', matches)
    expect(h).toMatchObject({ aWins: 1, bWins: 1, draws: 0, aPoints: 14, bPoints: 14 })
    expect(h.played).toHaveLength(2)
    expect(h.next?.date).toBe('2026-02-01')
  })
})

describe('compareTeams', () => {
  const teams = [
    { id: 'A', name: 'A', division_id: 1 }, { id: 'B', name: 'B', division_id: 1 },
    { id: 'C', name: 'C', division_id: 2 }, { id: 'D', name: 'D', division_id: 2 }
  ]
  const matches = [
    g('A', 21, 'B', 7), g('A', 14, 'C', 0), g('B', 7, 'D', 6),
    g('C', 28, 'D', 0), g('A', 0, 'B', 50, { type: 'Final' })
  ]
  const statRows = [
    { team: { id: 'A' }, player: { id: 1 }, touchdown: 3, sacks: 0 },
    { team: { id: 'B' }, player: { id: 2 }, touchdown: 1, sacks: 2 }
  ]
  const { metrics } = compareTeams({ aId: 'A', bId: 'C', teams, matches, statRows, statKeys: KEYS, statLabels: labels })
  const m = (k: string) => metrics.find(x => x.key === k)!

  it('lugar dentro de su propio grupo', () => {
    expect(m('place')).toMatchObject({ a: 1, b: 1, aText: '1º', bText: '1º' })
  })
  it('récord y promedios de temporada regular (sin la Final)', () => {
    expect(m('record')).toMatchObject({ aText: '2–0', bText: '1–1', better: 'high' })
    expect(m('for')).toMatchObject({ a: 17.5, b: 14 })
    expect(m('against')).toMatchObject({ a: 3.5, b: 7, better: 'low' })
    expect(edgeOf(m('against'))).toBe('a')
    expect(m('diff')).toMatchObject({ a: 28, b: 14, aText: '+28' })
  })
  it('estadísticas solo si alguno tiene', () => {
    expect(m('stat:touchdown')).toMatchObject({ a: 3, b: 0 })
    expect(metrics.find(x => x.key === 'stat:interceptions')).toBeUndefined()
  })
  it('equipo inexistente: sin renglones', () => {
    expect(compareTeams({ aId: 'A', bId: 'Z', teams, matches, statRows, statKeys: KEYS, statLabels: labels }).metrics).toEqual([])
  })
})

describe('comparePlayers', () => {
  const p = (id: number, team: string) => ({ player: { id, name: `J${id}` }, team: { id: team } })
  const rows = [
    { ...p(1, 'A'), match_id: 10, touchdown: 2, sacks: 1 },
    { ...p(1, 'A'), match_id: 11, touchdown: 1 },
    { ...p(2, 'B'), match_id: 10, touchdown: 1, interceptions: 2 },
    { ...p(3, 'B'), match_id: 10, touchdown: 5 }
  ]
  it('totales, lugar en la categoría y por partido', () => {
    const { metrics, gamesA, gamesB } = comparePlayers({ aId: 1, bId: 2, statRows: rows, statKeys: KEYS, statLabels: labels })
    expect([gamesA, gamesB]).toEqual([2, 1])
    const td = metrics.find(x => x.key === 'stat:touchdown')!
    expect(td).toMatchObject({ a: 3, b: 1 })
    expect(td.aNote).toBe('#2 de 3 · 1.5 por partido')
    expect(metrics.find(x => x.key === 'total')).toMatchObject({ a: 4, b: 3 })
    expect(metrics.find(x => x.key === 'attendance')).toBeUndefined()
  })
  it('con asistencia: partidos asistidos y porcentaje', () => {
    const { metrics, gamesA } = comparePlayers({
      aId: 1, bId: 2, statRows: rows, statKeys: KEYS, statLabels: labels,
      attendance: { a: { present: 4, total: 5 }, b: { present: 2, total: 5 } }
    })
    expect(gamesA).toBe(4)
    expect(metrics.find(x => x.key === 'attendance')).toMatchObject({ aText: '80%', bText: '40%', aNote: '4 de 5' })
  })
})
