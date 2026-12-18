import { describe, expect, it } from 'vitest'
import { calculateTable } from '../calculateTable'
import { DEFAULT_TIEBREAKER_CONFIG } from '../../constants/tiebreakerCriteria'
import { countsForStandings } from '../matchStages'

// Mejoras · E1 — Tabla de posiciones y criterios de desempate.

type Id = number | string
const team = (id: Id, name = `Equipo ${id}`, division_id: Id | null = null) => ({ id, name, division_id })

let nextId = 1
function game(local: Id, localPts: number, visit: Id, visitPts: number, extra: Record<string, unknown> = {}) {
  return {
    id: nextId++,
    status: 'Terminado',
    type: 'Regular',
    local_team: team(local),
    visit_team: team(visit),
    local_points: localPts,
    visit_points: visitPts,
    ...extra
  }
}

/** Solo los criterios indicados, en ese orden. */
const only = (...keys: string[]) => keys.map(key => ({ key, enabled: true }))
const order = (rows: { id: Id }[]) => rows.map(r => r.id)

describe('calculateTable · conteo', () => {
  it('forfeit: uno gana con el marcador de forfeit; sin nadie presente, derrota para ambos', () => {
    const rows = calculateTable([
      game(1, 0, 2, 6, { forfeit: 'local' }),
      game(3, 0, 4, 0, { forfeit: 'both' })
    ], [team(1), team(2), team(3), team(4)])
    const by = Object.fromEntries(rows.map(r => [r.id, r]))
    expect(by[2]).toMatchObject({ pj: 1, g: 1, puntos: 2, pf: 6 })
    expect(by[1]).toMatchObject({ pj: 1, p: 1, puntos: 0, pc: 6 })
    expect(by[3]).toMatchObject({ pj: 1, p: 1, e: 0, puntos: 0, pf: 0, pc: 0 })
    expect(by[4]).toMatchObject({ pj: 1, p: 1, e: 0, puntos: 0 })
  })

  it('suma PJ, G, E, P, PF, PC, diferencia y puntos (2 por victoria, 1 por empate)', () => {
    const table = calculateTable([
      game('A', 21, 'B', 14),
      game('A', 7, 'C', 7),
      game('B', 28, 'C', 0)
    ])
    const a = table.find(r => r.id === 'A')
    expect(a).toMatchObject({ pj: 2, g: 1, e: 1, p: 0, pf: 28, pc: 21, difference: 7, puntos: 3 })
    const c = table.find(r => r.id === 'C')
    expect(c).toMatchObject({ pj: 2, g: 0, e: 1, p: 1, pf: 7, pc: 35, difference: -28, puntos: 1 })
  })

  it('ignora partidos que no están Terminados', () => {
    const table = calculateTable([
      game('A', 21, 'B', 14),
      game('A', 0, 'B', 50, { status: 'Pendiente' }),
      game('A', 0, 'B', 50, { status: 'Por aprobar' })
    ])
    expect(table.find(r => r.id === 'B')).toMatchObject({ pj: 1, p: 1, pf: 14 })
  })

  it('incluye equipos sin partidos jugados con todo en cero', () => {
    const table = calculateTable([game('A', 7, 'B', 0)], [team('A'), team('B'), team('Z', 'Nuevo', 3)])
    expect(table).toHaveLength(3)
    expect(table.find(r => r.id === 'Z')).toMatchObject({ equipo: 'Nuevo', division_id: 3, pj: 0, puntos: 0, average: 0 })
  })

  it('el promedio es la diferencia por partido, a 2 decimales', () => {
    const table = calculateTable([game('A', 20, 'B', 10), game('A', 0, 'C', 1), game('A', 6, 'D', 0)])
    expect(table.find(r => r.id === 'A')?.average).toBe(5)
    const t2 = calculateTable([game('A', 10, 'B', 0), game('A', 0, 'C', 0), game('A', 0, 'D', 0)])
    expect(t2.find(r => r.id === 'A')?.average).toBe(3.33)
  })

  it('marcadores como texto se suman como números (no "6" + "7" = "67")', () => {
    const table = calculateTable([
      game('A', '6' as unknown as number, 'B', '0' as unknown as number),
      game('A', '7' as unknown as number, 'C', '0' as unknown as number)
    ])
    expect(table.find(r => r.id === 'A')?.pf).toBe(13)
  })

  it('sin partidos regresa la lista de equipos', () => {
    expect(calculateTable([], [team('A'), team('B')])).toHaveLength(2)
    expect(calculateTable([])).toEqual([])
  })
})

describe('calculateTable · desempates', () => {
  it('ordena por partidos ganados primero (configuración por defecto)', () => {
    const table = calculateTable([
      game('A', 7, 'B', 0),
      game('A', 7, 'C', 0),
      game('B', 7, 'C', 0)
    ])
    expect(order(table)).toEqual(['A', 'B', 'C'])
  })

  it('victorias vs puntos generales: un empate da puntos pero no victoria', () => {
    // A: 1G 0E 1P = 2 pts · B: 0G 3E = 3 pts
    const matches = [
      game('A', 7, 'X', 0), game('A', 0, 'Y', 7),
      game('B', 0, 'X', 0), game('B', 0, 'Y', 0), game('B', 0, 'Z', 0)
    ]
    const byWins = calculateTable(matches, [], only('wins')).filter(r => ['A', 'B'].includes(r.id))
    expect(order(byWins)).toEqual(['A', 'B'])
    const byPoints = calculateTable(matches, [], only('points')).filter(r => ['A', 'B'].includes(r.id))
    expect(order(byPoints)).toEqual(['B', 'A'])
  })

  it('puntos anotados: más es mejor', () => {
    const table = calculateTable([game('A', 10, 'X', 0), game('B', 30, 'Y', 0)], [], only('wins', 'scored'))
    expect(order(table).slice(0, 2)).toEqual(['B', 'A'])
  })

  it('puntos en contra: menos es mejor', () => {
    const table = calculateTable([game('A', 20, 'X', 14), game('B', 20, 'Y', 3)], [], only('wins', 'against'))
    expect(order(table).slice(0, 2)).toEqual(['B', 'A'])
  })

  it('suma de anotados y en contra: más es mejor', () => {
    const table = calculateTable([game('A', 10, 'X', 0), game('B', 10, 'Y', 8)], [], only('wins', 'sum'))
    expect(order(table).slice(0, 2)).toEqual(['B', 'A'])
  })

  it('promedio: mejor diferencia por partido', () => {
    const table = calculateTable([game('A', 10, 'X', 7), game('B', 30, 'Y', 0)], [], only('wins', 'average'))
    expect(order(table).slice(0, 2)).toEqual(['B', 'A'])
  })

  it('enfrentamiento directo: gana quien ganó el partido entre ellos', () => {
    // A y B empatan en victorias (2) y B tiene mejor diferencia, pero A le ganó a B.
    const matches = [
      game('A', 7, 'B', 6),
      game('A', 7, 'X', 0),
      game('B', 50, 'Y', 0),
      game('B', 50, 'Z', 0),
      game('X', 0, 'A', 0, { status: 'Pendiente' })
    ]
    const table = calculateTable(matches, [], only('wins', 'headToHead', 'average'))
    expect(order(table).slice(0, 2)).toEqual(['A', 'B'])
  })

  it('enfrentamiento directo: suma TODOS los partidos entre los dos (ida y vuelta)', () => {
    // A ganó la ida por 1, B ganó la vuelta por 20: en total B va arriba.
    const matches = [
      game('A', 7, 'B', 6),
      game('B', 27, 'A', 7),
      game('A', 7, 'X', 0),
      game('B', 7, 'Y', 0)
    ]
    const table = calculateTable(matches, [], only('wins', 'headToHead'))
    expect(order(table).slice(0, 2)).toEqual(['B', 'A'])
  })

  it('enfrentamiento directo: funciona aunque un id venga como texto y otro como número', () => {
    const matches = [
      { ...game(1, 14, 2, 7) },
      { ...game('2', 21, 'Y', 0) },
      { ...game('1', 0, 'Z', 7) }
    ]
    const table = calculateTable(matches, [team(1), team(2)], only('headToHead'))
    const ones = table.filter(r => String(r.id) === '1' || String(r.id) === '2')
    expect(ones.length).toBeGreaterThanOrEqual(2)
    // El 1 le ganó al 2.
    const idx1 = table.findIndex(r => r.id === 1)
    const idx2 = table.findIndex(r => r.id === 2)
    expect(idx1).toBeLessThan(idx2)
  })

  it('enfrentamiento directo sin partido entre ellos pasa al siguiente criterio', () => {
    const matches = [game('A', 7, 'X', 0), game('B', 30, 'Y', 0)]
    const table = calculateTable(matches, [], only('wins', 'headToHead', 'scored'))
    expect(order(table).slice(0, 2)).toEqual(['B', 'A'])
  })

  it('respeta el orden configurado por la liga y salta los desactivados', () => {
    // A: más anotados · B: menos en contra
    const matches = [game('A', 40, 'X', 20), game('B', 10, 'Y', 0)]
    const scoredFirst = calculateTable(matches, [], [
      { key: 'wins', enabled: true }, { key: 'scored', enabled: true }, { key: 'against', enabled: true }
    ])
    expect(order(scoredFirst).slice(0, 2)).toEqual(['A', 'B'])
    const scoredOff = calculateTable(matches, [], [
      { key: 'wins', enabled: true }, { key: 'scored', enabled: false }, { key: 'against', enabled: true }
    ])
    expect(order(scoredOff).slice(0, 2)).toEqual(['B', 'A'])
  })

  it('criterios desconocidos se ignoran y config vacía/nula usa el default', () => {
    const matches = [game('A', 7, 'B', 0)]
    expect(order(calculateTable(matches, [], [{ key: 'inventado', enabled: true }, ...only('wins')]))).toEqual(['A', 'B'])
    expect(order(calculateTable(matches, [], null as unknown as typeof DEFAULT_TIEBREAKER_CONFIG))).toEqual(['A', 'B'])
  })
})

describe('countsForStandings', () => {
  it('solo cuenta temporada regular (sin playoffs ni scrimmage)', () => {
    expect(countsForStandings('Regular')).toBe(true)
    expect(countsForStandings(null)).toBe(true)
    expect(countsForStandings('Cuartos')).toBe(false)
    expect(countsForStandings('Semifinal')).toBe(false)
    expect(countsForStandings('Final')).toBe(false)
    expect(countsForStandings('Scrimmage')).toBe(false)
  })

  it('un playoff no cambia la tabla si se filtra antes', () => {
    const matches = [game('A', 7, 'B', 0), game('B', 50, 'A', 0, { type: 'Final' })]
    const table = calculateTable(matches.filter(m => countsForStandings(m.type)))
    expect(table.find(r => r.id === 'B')).toMatchObject({ pj: 1, g: 0 })
  })
})
