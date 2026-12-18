import { describe, expect, it } from 'vitest'

import { bracketColumns, pickMatchOfTheDay } from '../exportHelpers'

const team = (id: number) => ({ id, name: `E${id}` })
const game = (id: number, l: number, v: number, status = 'Pendiente') => ({ id, status, local_team: team(l), visit_team: team(v) })
const row = (lugar: number, pj = 3) => ({ lugar, pj })

describe('pickMatchOfTheDay', () => {
  const standings = { 1: row(1), 2: row(2), 3: row(3), 4: row(4), 5: row(5), 6: row(6) }

  it('elige el duelo entre los mejor colocados', () => {
    const games = [game(10, 1, 6), game(11, 2, 3), game(12, 4, 5)]
    expect(pickMatchOfTheDay(games, standings)?.id).toBe(11)
  })

  it('ignora partidos jugados o por aprobar', () => {
    const games = [game(10, 1, 2, 'Terminado'), game(11, 3, 4), game(12, 5, 6, 'Por aprobar'), game(13, 5, 6)]
    expect(pickMatchOfTheDay(games, standings)?.id).toBe(11)
  })

  it('sin tabla o con un solo partido no hay destacado', () => {
    expect(pickMatchOfTheDay([game(10, 1, 2), game(11, 3, 4)], {})).toBeNull()
    expect(pickMatchOfTheDay([game(10, 1, 2)], standings)).toBeNull()
  })
})

describe('bracketColumns', () => {
  it('rellena con "por definir" las rondas que faltan', () => {
    const cols = bracketColumns({ Cuartos: [1, 2, 3, 4].map(i => ({ id: i })), Semifinal: [{ id: 5 }] })
    expect(cols.map(c => c.stage)).toEqual(['Cuartos', 'Semifinal', 'Final'])
    expect(cols.map(c => c.slots.length)).toEqual([4, 2, 1])
    expect(cols[1].slots[1]).toBeNull()
    expect(cols[2].slots[0]).toBeNull()
  })

  it('empieza en la primera ronda con partidos', () => {
    const cols = bracketColumns({ Semifinal: [{ id: 1 }, { id: 2 }], Final: [{ id: 3 }] })
    expect(cols.map(c => c.slots.length)).toEqual([2, 1])
  })

  it('sin playoffs', () => {
    expect(bracketColumns({})).toEqual([])
  })
})
