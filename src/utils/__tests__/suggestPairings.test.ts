import { describe, expect, it } from 'vitest'
import { hasCrossDivisionHistory, lateness, orderForSlots, seasonHistory, suggestPairings } from '../suggestPairings'
import type { PairTeam, PastMatch } from '../suggestPairings'

function seeded(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32 }
}

const teamsOf = (n: number, division?: (i: number) => string): PairTeam[] =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, division: division ? division(i) : null }))

/** Simula noches seguidas usando siempre la sugerencia. */
function simulate(teams: PairTeam[], nights: number, seed = 7, byDivision = false) {
  const past: PastMatch[] = []
  const rests: string[][] = []
  const rng = seeded(seed)
  for (let night = 0; night < nights; night++) {
    const r = suggestPairings({ teams, past, byDivision, rng })
    const date = `2027-01-${String(night + 1).padStart(2, '0')}`
    r.pairs.forEach(p => past.push({ matchdayId: `md${night}`, date, home: p.home, away: p.away }))
    rests.push(r.rests)
  }
  return { past, rests }
}

const meetings = (past: PastMatch[]) => {
  const m = new Map<string, number>()
  past.forEach(p => { const k = [p.home, p.away].sort().join('|'); m.set(k, (m.get(k) || 0) + 1) })
  return m
}

describe('suggestPairings', () => {
  for (const n of [4, 6, 8, 10, 12, 14]) {
    it(`${n} equipos: vuelta completa sin repetir rival (varias semillas)`, () => {
      for (let seed = 1; seed <= 5; seed++) {
        const { past } = simulate(teamsOf(n), n - 1, seed)
        const m = meetings(past)
        expect(m.size).toBe((n * (n - 1)) / 2)
        expect([...m.values()].every(v => v === 1)).toBe(true)
      }
    })
  }

  for (const n of [5, 7, 9]) {
    it(`${n} equipos (impar): cada quien descansa una vez y sin repetir rival`, () => {
      for (let seed = 1; seed <= 5; seed++) {
        const { past, rests } = simulate(teamsOf(n), n, seed)
        const m = meetings(past)
        expect(m.size).toBe((n * (n - 1)) / 2)
        expect([...m.values()].every(v => v === 1)).toBe(true)
        const flat = rests.flat()
        expect(flat).toHaveLength(n)
        expect(new Set(flat).size).toBe(n)
      }
    })
  }

  it('segunda vuelta: nadie juega por tercera vez antes que todos repitan', () => {
    const { past } = simulate(teamsOf(6), 10, 3)
    const m = meetings(past)
    expect([...m.values()].every(v => v === 2)).toBe(true)
  })

  it('no descansa dos noches seguidas', () => {
    const { rests } = simulate(teamsOf(7), 14, 11)
    for (let i = 1; i < rests.length; i++) {
      expect(rests[i].some(id => rests[i - 1].includes(id))).toBe(false)
    }
  })

  it('local y visitante parejo', () => {
    const { past } = simulate(teamsOf(6), 5, 5)
    const home = new Map<string, number>()
    past.forEach(p => home.set(p.home, (home.get(p.home) || 0) + 1))
    const values = teamsOf(6).map(t => home.get(String(t.id)) || 0)
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1)
  })

  it('por división: solo cruces dentro de cada división', () => {
    const teams = teamsOf(8, i => (i < 4 ? 'A' : 'B'))
    const r = suggestPairings({ teams, past: [], byDivision: true, rng: seeded(2) })
    const div = new Map(teams.map(t => [t.id, t.division]))
    expect(r.pairs).toHaveLength(4)
    expect(r.pairs.every(p => div.get(p.home) === div.get(p.away))).toBe(true)
  })

  it('divisiones impares: un descanso por división', () => {
    const teams = teamsOf(6, i => (i < 3 ? 'A' : 'B'))
    const r = suggestPairings({ teams, past: [], byDivision: true, rng: seeded(2) })
    expect(r.pairs).toHaveLength(2)
    expect(r.rests).toHaveLength(2)
  })

  it('con historial manual desordenado evita los cruces ya jugados', () => {
    const teams = teamsOf(4)
    const past: PastMatch[] = [
      { matchdayId: 'a', date: '2027-01-01', home: 't1', away: 't2' },
      { matchdayId: 'a', date: '2027-01-01', home: 't3', away: 't4' }
    ]
    const r = suggestPairings({ teams, past, rng: seeded(1) })
    const keys = r.pairs.map(p => [p.home, p.away].sort().join('|'))
    expect(keys).not.toContain('t1|t2')
    expect(keys).not.toContain('t3|t4')
  })

  it('menos de dos equipos: nada que emparejar', () => {
    expect(suggestPairings({ teams: teamsOf(1), past: [] })).toEqual({ pairs: [], rests: ['t1'] })
    expect(suggestPairings({ teams: [], past: [] })).toEqual({ pairs: [], rests: [] })
  })
})

describe('historial y horarios', () => {
  it('seasonHistory cuenta descansos y quién descansó la última noche', () => {
    const h = seasonHistory(['a', 'b', 'c'], [
      { matchdayId: '1', date: '2027-01-01', home: 'a', away: 'b' },
      { matchdayId: '2', date: '2027-01-08', home: 'c', away: 'a' }
    ])
    expect(h.rested.get('c')).toBe(1)
    expect(h.rested.get('b')).toBe(1)
    expect([...h.restedLast]).toEqual(['b'])
    expect(h.home.get('a')).toBe(1)
  })

  it('hasCrossDivisionHistory', () => {
    const teams = teamsOf(4, i => (i < 2 ? 'A' : 'B'))
    expect(hasCrossDivisionHistory(teams, [{ matchdayId: '1', home: 't1', away: 't2' }])).toBe(false)
    expect(hasCrossDivisionHistory(teams, [{ matchdayId: '1', home: 't1', away: 't3' }])).toBe(true)
  })

  it('quien suele jugar temprano pasa al final y viceversa', () => {
    const late = lateness([
      { night: '1', hour: '18:00', home: 'a', away: 'b' },
      { night: '1', hour: '19:00', home: 'c', away: 'd' }
    ])
    expect(late.get('a')).toBe(0)
    expect(late.get('c')).toBe(1)
    const ordered = orderForSlots([{ home: 'a', away: 'b' }, { home: 'c', away: 'd' }], late)
    expect(ordered[0].home).toBe('c')
  })
})
