import { describe, expect, it } from 'vitest'
import {
  buildCombinedBracket,
  buildCrossoverBrackets,
  buildRoundsCascade,
  distributeTeamsIntoGroups,
  generateGroupMatchups,
  roundLabelForDepth,
  shuffle
} from '../tournamentGenerators'

// Mejoras · E1 — Asistente de torneo (grupos, partidos y brackets).

type T = { id: string }
const teams = (n: number, prefix = 'T'): T[] => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}` }))
const ids = (list: T[]) => list.map(t => t.id)
const pairKey = (a: T, b: T) => [a.id, b.id].sort().join('-')

describe('shuffle', () => {
  it('no modifica el original y conserva los mismos elementos', () => {
    const list = teams(8)
    const copy = [...list]
    const out = shuffle(list)
    expect(list).toEqual(copy)
    expect(ids(out).sort()).toEqual(ids(list).sort())
  })
})

describe('distributeTeamsIntoGroups', () => {
  it.each([[8, 2], [9, 2], [10, 3], [5, 4]])('%i equipos en %i grupos quedan parejos', (n, g) => {
    const groups = distributeTeamsIntoGroups(teams(n), g)
    expect(groups).toHaveLength(g)
    const sizes = groups.map(x => x.length)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
    expect(groups.flat()).toHaveLength(n)
    expect(new Set(ids(groups.flat())).size).toBe(n)
  })
})

describe('generateGroupMatchups', () => {
  it('menos de 2 equipos: sin partidos', () => {
    expect(generateGroupMatchups(teams(1), 3)).toEqual([])
    expect(generateGroupMatchups([], 3)).toEqual([])
  })

  it('nadie juega contra sí mismo', () => {
    for (let run = 0; run < 30; run++) {
      generateGroupMatchups(teams(6), 4).forEach(({ a, b }) => expect(a.id).not.toBe(b.id))
    }
  })

  it('grupo de 4 a 3 partidos = todos contra todos, sin repetir', () => {
    for (let run = 0; run < 30; run++) {
      const games = generateGroupMatchups(teams(4), 3)
      expect(games).toHaveLength(6)
      expect(games.every(g => !g.repeat)).toBe(true)
      expect(new Set(games.map(g => pairKey(g.a, g.b))).size).toBe(6)
    }
  })

  it('cada equipo llega a su meta de partidos (grupo par)', () => {
    for (let run = 0; run < 50; run++) {
      const list = teams(6)
      const games = generateGroupMatchups(list, 3)
      const count = new Map(list.map(t => [t.id, 0]))
      games.forEach(({ a, b }) => { count.set(a.id, count.get(a.id)! + 1); count.set(b.id, count.get(b.id)! + 1) })
      list.forEach(t => expect(count.get(t.id)).toBe(3))
    }
  })

  it.each([[6, 3], [6, 5], [8, 3], [8, 5], [10, 4], [5, 2], [5, 4]])('%i equipos a %i partidos: nadie corto y sin repetir rival', (n, k) => {
    for (let run = 0; run < 100; run++) {
      const list = teams(n)
      const games = generateGroupMatchups(list, k)
      const count = new Map(list.map(t => [t.id, 0]))
      games.forEach(({ a, b }) => { count.set(a.id, count.get(a.id)! + 1); count.set(b.id, count.get(b.id)! + 1) })
      list.forEach(t => expect(count.get(t.id)).toBe(k))
      expect(games.some(g => g.repeat)).toBe(false)
      expect(new Set(games.map(g => pairKey(g.a, g.b))).size).toBe(games.length)
    }
  })

  it('grupo impar con total impar: solo uno queda con un partido menos', () => {
    for (let run = 0; run < 100; run++) {
      const list = teams(7)
      const games = generateGroupMatchups(list, 3)
      const count = new Map(list.map(t => [t.id, 0]))
      games.forEach(({ a, b }) => { count.set(a.id, count.get(a.id)! + 1); count.set(b.id, count.get(b.id)! + 1) })
      const values = list.map(t => count.get(t.id)!).sort()
      expect(values).toEqual([2, 3, 3, 3, 3, 3, 3])
    }
  })

  it('grupo chico: repite rivales (marcados) para llegar a la meta', () => {
    const games = generateGroupMatchups(teams(2), 3)
    expect(games).toHaveLength(3)
    expect(games.filter(g => g.repeat)).toHaveLength(2)
  })

  it('nunca pasa de la meta de partidos por equipo', () => {
    for (let run = 0; run < 50; run++) {
      const list = teams(5)
      const games = generateGroupMatchups(list, 2)
      const count = new Map(list.map(t => [t.id, 0]))
      games.forEach(({ a, b }) => { count.set(a.id, count.get(a.id)! + 1); count.set(b.id, count.get(b.id)! + 1) })
      list.forEach(t => expect(count.get(t.id)).toBeLessThanOrEqual(2))
    }
  })
})

describe('buildRoundsCascade y nombres de ronda', () => {
  it('8 equipos: cuartos → semis → final', () => {
    const r1 = [[1, 2], [3, 4], [5, 6], [7, 8]]
    const rounds = buildRoundsCascade(r1)
    expect(rounds.map(r => r.length)).toEqual([4, 2, 1])
    expect(rounds.map((_, i) => roundLabelForDepth(rounds.length, i))).toEqual(['Cuartos', 'Semifinal', 'Final'])
  })

  it('16 equipos: la primera ronda se llama "Ronda 1"', () => {
    const rounds = buildRoundsCascade(Array.from({ length: 8 }, () => [0, 0]))
    expect(rounds.map(r => r.length)).toEqual([8, 4, 2, 1])
    expect(roundLabelForDepth(rounds.length, 0)).toBe('Ronda 1')
  })

  it('un solo partido es directamente la final', () => {
    const rounds = buildRoundsCascade([[1, 2]])
    expect(rounds).toHaveLength(1)
    expect(roundLabelForDepth(1, 0)).toBe('Final')
  })
})

const division = (id: string, n: number) => ({ id, name: `Grupo ${id}`, teams: teams(n, id) })

describe('buildCombinedBracket', () => {
  it('2 grupos, 2 por grupo: 1º de un grupo contra 2º del otro', () => {
    const { round1, size } = buildCombinedBracket([division('A', 4), division('B', 4)], 2)
    expect(size).toBe(4)
    expect(round1.map(([x, y]: T[]) => [x.id, y.id])).toEqual([['A1', 'B2'], ['A2', 'B1']])
  })

  it('4 grupos, 1 por grupo: 4 clasificados en 2 partidos', () => {
    const { round1, size } = buildCombinedBracket(['A', 'B', 'C', 'D'].map(g => division(g, 3)), 1)
    expect(size).toBe(4)
    expect(round1).toHaveLength(2)
    expect(new Set(round1.flat().map((t: T) => t.id)).size).toBe(4)
  })

  it('clasificados impares: entra el mejor segundo para completar la llave', () => {
    // 3 grupos × 1: el mejor 2º (según rankCandidates) completa a 4.
    const rank = (list: T[]) => [...list].sort((a, b) => (a.id === 'C2' ? -1 : b.id === 'C2' ? 1 : 0))
    const { round1, size, wildcards } = buildCombinedBracket(['A', 'B', 'C'].map(g => division(g, 3)), 1, rank)
    expect(size).toBe(4)
    expect(ids(wildcards)).toEqual(['C2'])
    expect(round1).toHaveLength(2)
    expect(new Set(round1.flat().map((t: T) => t.id))).toEqual(new Set(['A1', 'B1', 'C1', 'C2']))
    // C2 no empieza contra C1
    expect(round1.some(([x, y]: T[]) => [x.id, y.id].sort().join() === 'C1,C2')).toBe(false)
  })

  it('5 grupos × 1: entran los 3 mejores segundos y la llave es de 8', () => {
    const { round1, size, wildcards } = buildCombinedBracket(['A', 'B', 'C', 'D', 'E'].map(g => division(g, 3)), 1)
    expect(size).toBe(8)
    expect(wildcards).toHaveLength(3)
    expect(round1).toHaveLength(4)
    expect(round1.every(([x, y]: T[]) => x.id[0] !== y.id[0])).toBe(true)
  })

  it('llave ya completa: no entra nadie extra', () => {
    const { wildcards } = buildCombinedBracket([division('A', 4), division('B', 4)], 2)
    expect(wildcards).toHaveLength(0)
  })
})

describe('buildCrossoverBrackets', () => {
  it('cruce A–B con 2 por grupo: A1–B2 y B1–A2 en un solo bracket', () => {
    const brackets = buildCrossoverBrackets([division('A', 4), division('B', 4)], { A: 'B', B: 'A' }, 2)
    expect(brackets).toHaveLength(1)
    expect(brackets[0].label).toBe('Grupo A y Grupo B')
    expect(brackets[0].round1.map(([x, y]: T[]) => [x.id, y.id])).toEqual([['A1', 'B2'], ['B1', 'A2']])
  })

  it('grupo sin pareja juega 1º vs 2º en su propio bracket', () => {
    const brackets = buildCrossoverBrackets([division('A', 4), division('B', 4), division('C', 4)], { A: 'B', B: 'A', C: null }, 2)
    expect(brackets).toHaveLength(2)
    const c = brackets.find((b: { divisionId: string }) => b.divisionId === 'C')
    expect(c.round1.map(([x, y]: T[]) => [x.id, y.id])).toEqual([['C1', 'C2']])
  })

  it('grupo sin pareja y con 1 solo clasificado no arma bracket', () => {
    const brackets = buildCrossoverBrackets([division('A', 4), division('B', 4), division('C', 4)], { A: 'B', B: 'A' }, 1)
    expect(brackets).toHaveLength(1)
    expect(brackets[0].round1.map(([x, y]: T[]) => [x.id, y.id])).toEqual([['A1', 'B1']])
  })

  it('cada grupo aparece en un solo bracket', () => {
    const brackets = buildCrossoverBrackets(['A', 'B', 'C', 'D'].map(g => division(g, 4)), { A: 'C', C: 'A', B: 'D', D: 'B' }, 2)
    expect(brackets).toHaveLength(2)
    const all = brackets.flatMap((b: { round1: T[][] }) => b.round1.flat().map(t => t.id))
    expect(new Set(all).size).toBe(all.length)
  })
})
