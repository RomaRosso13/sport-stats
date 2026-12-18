import { describe, expect, it } from 'vitest'
import { buildCategoryResult, withChampion, toPayload } from '../seasonClose'
import { allTimeRecords, careers, filterResults, hallOfFame, historyFilters, playerCareer, teamHistory, titleNumber, titlesByTeam } from '../history'
import type { SeasonResult } from '../history'

// Mejoras · A8 — Cerrar temporada e Historia.

const T = (id: string, extra = {}) => ({ id, name: id, primary_color: '#111111', lineage_key: `L-${id}`, ...extra })
let n = 1
const g = (l: string, lp: number, v: string, vp: number, extra: Record<string, unknown> = {}) => ({
  id: n++, status: 'Terminado', type: 'Regular', date: `2026-03-${String(n).padStart(2, '0')}`,
  local_team: { id: l, name: l }, visit_team: { id: v, name: v }, local_points: lp, visit_points: vp, ...extra
})
const stat = (pid: number, team: string, match: number, td = 0, extra = {}) => ({
  match_id: match, player: { id: pid, name: `J${pid}`, number: pid, career_key: `C-${pid}` }, team: { id: team }, touchdown: td, ...extra
})

describe('buildCategoryResult', () => {
  const teams = [T('A'), T('B'), T('C'), T('D')]
  const regular = [g('A', 28, 'B', 0), g('A', 14, 'C', 7), g('B', 7, 'C', 0), g('C', 21, 'D', 0), g('B', 14, 'D', 7), g('A', 7, 'D', 0)]

  it('con Final: el ganador es campeón automático', () => {
    const final = g('B', 21, 'A', 14, { type: 'Final', date: '2026-04-30' })
    const semi = g('C', 0, 'B', 7, { type: 'Semifinal' })
    const r = buildCategoryResult({ category: { id: 1, type: 'Mixto' }, teams, matches: [...regular, semi, final], statRows: [] })
    expect(r.champion?.name).toBe('B')
    expect(r.runner_up?.name).toBe('A')
    expect(r.champion_source).toBe('final')
    expect(r.final_match).toMatchObject({ local: { name: 'B', points: 21 }, visit: { name: 'A', points: 14 } })
    expect(r.category_key).toBe('mixto')
    expect(r.ended_on).toBe('2026-04-30')
    const finish = Object.fromEntries(r.standings.map(s => [s.name, s.finish]))
    expect(finish).toEqual({ A: 'Subcampeón', B: 'Campeón', C: 'Semifinal', D: '4º' })
    // La tabla final es de temporada regular.
    expect(r.standings[0]).toMatchObject({ name: 'A', place: 1, g: 3, p: 0 })
  })

  it('sin playoffs: primero de la tabla', () => {
    const r = buildCategoryResult({ category: { id: 1, type: 'Mixto' }, teams, matches: regular, statRows: [] })
    expect(r.champion?.name).toBe('A')
    expect(r.runner_up?.name).toBe('B')
    expect(r.champion_source).toBe('tabla')
    expect(r.final_match).toBeNull()
  })

  it('varias finales: pide revisión', () => {
    const r = buildCategoryResult({
      category: { id: 1, type: 'Mixto' }, teams,
      matches: [...regular, g('A', 7, 'B', 0, { type: 'Final' }), g('C', 7, 'D', 0, { type: 'Final' })], statRows: []
    })
    expect(r.needs_review).toBe(true)
  })

  it('lugar dentro de cada división', () => {
    const t2 = [T('A', { division_id: 1 }), T('B', { division_id: 1 }), T('C', { division_id: 2 }), T('D', { division_id: 2 })]
    const r = buildCategoryResult({ category: { id: 1, type: 'Mixto' }, teams: t2, matches: regular, statRows: [], divisions: [{ id: 1, name: 'Oro' }, { id: 2, name: 'Plata' }] })
    const c = r.standings.find(s => s.name === 'C')!
    expect(c).toMatchObject({ place: 1, division: 'Plata' })
  })

  it('totales de jugadores, récords y racha', () => {
    const matches = [g('A', 28, 'B', 0), g('A', 49, 'C', 42), g('A', 7, 'B', 0)]
    const statRows = [stat(1, 'A', matches[0].id as number, 4), stat(1, 'A', matches[1].id as number, 7), stat(2, 'B', matches[0].id as number, 0, { sacks: 2 }), stat(3, 'B', matches[0].id as number, 0)]
    const r = buildCategoryResult({ category: { id: 1, type: 'Mixto' }, teams, matches, statRows })
    expect(r.players).toHaveLength(2)
    expect(r.players.find(p => p.player_id === 1)).toMatchObject({ career_key: 'C-1', touchdown: 11, games: 2, team: { name: 'A', lineage_key: 'L-A' } })
    expect(r.records.topGame).toMatchObject({ total: 91, local: 'A', visit: 'C' })
    expect(r.records.biggestWin).toMatchObject({ margin: 28, winner: 'A' })
    expect(r.records.bestPlayerGame).toMatchObject({ name: 'J1', value: 7 })
    expect(r.records.longestStreak).toMatchObject({ team: 'A', length: 3 })
  })

  it('ignora scrimmages y pendientes', () => {
    const r = buildCategoryResult({ category: { id: 1, type: 'Mixto' }, teams, matches: [g('A', 7, 'B', 0), g('B', 99, 'A', 0, { type: 'Scrimmage' }), g('B', 99, 'A', 0, { status: 'Pendiente' })], statRows: [] })
    expect(r.match_count).toBe(1)
    expect(r.champion?.name).toBe('A')
  })

  it('el admin corrige el campeón: queda manual', () => {
    const base = buildCategoryResult({ category: { id: 1, type: 'Mixto' }, teams, matches: regular, statRows: [] })
    const fixed = withChampion(base, 'C', 'A')
    expect(fixed.champion?.name).toBe('C')
    expect(fixed.champion_source).toBe('manual')
    expect(fixed.standings.find(s => s.name === 'C')?.finish).toBe('Campeón')
    expect(fixed.standings.find(s => s.name === 'B')?.finish).toBe('2º')
    expect(withChampion(base, 'A', 'B').champion_source).toBe('tabla')
    expect('needs_review' in toPayload(fixed)).toBe(false)
  })
})

describe('historia', () => {
  const res = (id: number, season: string, date: string, champ: string, players: [string, string, number][], extra: Partial<SeasonResult> = {}): SeasonResult => ({
    id, season_name: season, category_name: 'Mixto', category_key: 'mixto', circuit: 'Sabatino', ended_on: date,
    champion: { team_id: champ, lineage_key: `L-${champ}`, name: champ },
    standings: ['A', 'B'].map((t, i) => ({ team_id: t, lineage_key: `L-${t}`, name: t, place: i + 1, pj: 10, g: t === champ ? 9 : 5, p: t === champ ? 1 : 5, e: 0, pf: 100, pc: 50, finish: t === champ ? 'Campeón' : '2º' })),
    players: players.map(([key, team, td]) => ({ career_key: key, player_id: key, name: key, team: { team_id: team, lineage_key: `L-${team}`, name: team }, touchdown: td, touchdown_pass: 0, sacks: 0, interceptions: 0, games: 10 })),
    ...extra
  })
  const results = [
    res(1, 'T25', '2025-06-01', 'A', [['ana', 'A', 10], ['beto', 'B', 4]]),
    res(2, 'T26', '2025-12-01', 'B', [['ana', 'B', 6], ['beto', 'B', 9]], { records: { longestStreak: { team: 'B', length: 12 } } }),
    res(3, 'T27', '2026-06-01', 'A', [['ana', 'A', 3]]),
    res(4, 'Otro', '2026-06-01', 'A', [], { circuit: null })
  ]

  it('filtros por circuito y categoría', () => {
    const f = historyFilters(results)
    expect(f.circuits).toEqual(['Sabatino', ''])
    expect(f.categoriesFor('Sabatino')).toEqual([{ key: 'mixto', name: 'Mixto' }])
    expect(filterResults(results, 'Sabatino', 'mixto').map(r => r.id)).toEqual([3, 2, 1])
  })

  it('títulos por equipo y número de título', () => {
    const sab = filterResults(results, 'Sabatino', 'mixto')
    expect(titlesByTeam(sab).map(t => [t.team.name, t.count])).toEqual([['A', 2], ['B', 1]])
    expect(titleNumber(sab, sab[0])).toBe(2)
    expect(titleNumber(sab, sab[2])).toBe(1)
  })

  it('carreras: suma temporadas y guarda el paso por equipos', () => {
    const sab = filterResults(results, 'Sabatino', 'mixto')
    const ana = careers(sab).find(c => c.key === 'ana')!
    expect(ana).toMatchObject({ seasons: 3, teams: ['A', 'B', 'A'], totals: { touchdown: 19 } })
    expect(hallOfFame(sab, 'touchdown').map(c => c.key)).toEqual(['ana', 'beto'])
  })

  it('récords de todos los tiempos', () => {
    const recs = allTimeRecords(filterResults(results, 'Sabatino', 'mixto'))
    expect(recs.find(r => r.key === 'streak')).toMatchObject({ who: 'B', value: '12' })
    expect(recs.find(r => r.key === 'season')).toMatchObject({ value: '9–1' })
  })

  it('historial de equipo y carrera de jugador', () => {
    const h = teamHistory(results, 'L-A')
    expect(h.map(x => [x.season, x.finish, x.champion])).toEqual([['T27', 'Campeón', true], ['Otro', 'Campeón', true], ['T26', '2º', false], ['T25', 'Campeón', true]])
    const c = playerCareer(results, 'ana')!
    expect(c.totals.touchdown).toBe(19)
    expect(c.ranks.touchdown).toBe(1)
    expect(c.titles).toBe(3)
    expect(playerCareer(results, 'nadie')).toBeNull()
  })
})
