/**
 * Mejoras · B2 — "Sugerir cruces" mejorado.
 *
 * Empareja a los equipos libres de una noche viendo toda la temporada, no
 * solo al siguiente equipo de la lista:
 *  - Nadie repite rival mientras le queden rivales sin enfrentar (en la
 *    segunda vuelta, nadie juega por tercera vez antes de tiempo, etc.).
 *  - Con número impar, el descanso se trata como un rival más ("DESCANSA"):
 *    así cada equipo descansa una vez por vuelta y nunca dos noches seguidas
 *    si se puede evitar.
 *  - Revisa una noche hacia adelante para no dejar la vuelta "atorada"
 *    (que al final solo queden cruces repetidos).
 *  - Local/visitante parejo y horarios temprano/tarde repartidos.
 * Todo es lógica pura (sin Supabase) y tiene pruebas.
 */

export type Id = string
export const REST: Id = '__descansa__'

export type PairTeam = { id: Id; division?: Id | null }
export type PastMatch = {
  matchdayId: Id
  date?: string | null
  hour?: string | null
  home: Id
  away: Id
}
export type Pairing = { home: Id; away: Id }
export type PairingResult = { pairs: Pairing[]; rests: Id[] }

const key = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`)

export type SeasonHistory = {
  /** Veces que se han enfrentado (llave ordenada). */
  met: Map<string, number>
  /** Veces que cada equipo ha descansado. */
  rested: Map<Id, number>
  /** Equipos que descansaron la noche más reciente. */
  restedLast: Set<Id>
  /** Partidos como local. */
  home: Map<Id, number>
}

/** Historial de la categoría: cruces, descansos y localías. */
export function seasonHistory(teamIds: Id[], past: PastMatch[]): SeasonHistory {
  const met = new Map<string, number>()
  const home = new Map<Id, number>()
  const rested = new Map<Id, number>()
  const nights = new Map<Id, { date: string; played: Set<Id> }>()

  past.forEach(m => {
    met.set(key(m.home, m.away), (met.get(key(m.home, m.away)) || 0) + 1)
    home.set(m.home, (home.get(m.home) || 0) + 1)
    const night = nights.get(m.matchdayId) || { date: m.date || '', played: new Set<Id>() }
    night.played.add(m.home)
    night.played.add(m.away)
    if (m.date && m.date > night.date) night.date = m.date
    nights.set(m.matchdayId, night)
  })

  const ordered = [...nights.entries()].sort((a, b) => a[1].date.localeCompare(b[1].date) || a[0].localeCompare(b[0]))
  ordered.forEach(([, night]) => {
    teamIds.forEach(id => { if (!night.played.has(id)) rested.set(id, (rested.get(id) || 0) + 1) })
  })
  const last = ordered[ordered.length - 1]?.[1]
  const restedLast = new Set(last ? teamIds.filter(id => !last.played.has(id)) : [])

  return { met, rested, restedLast, home }
}

// ---------------------------------------------------------------------------
// Emparejamiento perfecto de costo mínimo (exacto hasta 20 nodos).

type Cost = (i: number, j: number) => number

function exactMatching(n: number, cost: Cost): number[][] {
  const full = (1 << n) - 1
  const best = new Float64Array(1 << n).fill(Infinity)
  const choice = new Int8Array(1 << n).fill(-1)
  best[full] = 0
  for (let mask = full - 1; mask >= 0; mask--) {
    let i = 0
    while (mask & (1 << i)) i++
    for (let j = i + 1; j < n; j++) {
      if (mask & (1 << j)) continue
      const next = mask | (1 << i) | (1 << j)
      const value = cost(i, j) + best[next]
      if (value < best[mask]) { best[mask] = value; choice[mask] = j }
    }
  }
  const pairs: number[][] = []
  let mask = 0
  while (mask !== full) {
    let i = 0
    while (mask & (1 << i)) i++
    const j = choice[mask]
    pairs.push([i, j])
    mask |= (1 << i) | (1 << j)
  }
  return pairs
}

/** Para ligas grandes: voraz y luego intercambios mientras mejore. */
function greedyMatching(n: number, cost: Cost): number[][] {
  const left = Array.from({ length: n }, (_, i) => i)
  const pairs: number[][] = []
  while (left.length) {
    const i = left.shift() as number
    let bestK = 0
    left.forEach((j, k) => { if (cost(i, j) < cost(i, left[bestK])) bestK = k })
    pairs.push([i, left.splice(bestK, 1)[0]])
  }
  let improved = true
  for (let guard = 0; improved && guard < 200; guard++) {
    improved = false
    for (let p = 0; p < pairs.length; p++) {
      for (let q = p + 1; q < pairs.length; q++) {
        const [a, b] = pairs[p]
        const [c, d] = pairs[q]
        const now = cost(a, b) + cost(c, d)
        if (cost(a, c) + cost(b, d) < now) { pairs[p] = [a, c]; pairs[q] = [b, d]; improved = true }
        else if (cost(a, d) + cost(b, c) < now) { pairs[p] = [a, d]; pairs[q] = [b, c]; improved = true }
      }
    }
  }
  return pairs
}

function minCostMatching(n: number, cost: Cost) {
  return n <= 20 ? exactMatching(n, cost) : greedyMatching(n, cost)
}

/** ¿Se pueden emparejar todos usando solo las parejas permitidas? */
function hasPerfectMatching(n: number, allowed: (i: number, j: number) => boolean): boolean {
  if (n % 2) return false
  if (n > 20) return true
  const memo = new Map<number, boolean>()
  const full = (1 << n) - 1
  const go = (mask: number): boolean => {
    if (mask === full) return true
    const cached = memo.get(mask)
    if (cached !== undefined) return cached
    let i = 0
    while (mask & (1 << i)) i++
    let ok = false
    for (let j = i + 1; j < n && !ok; j++) {
      if (!(mask & (1 << j)) && allowed(i, j)) ok = go(mask | (1 << i) | (1 << j))
    }
    memo.set(mask, ok)
    return ok
  }
  return go(0)
}

// ---------------------------------------------------------------------------

const MEET = 1000      // por cada vez que ya se enfrentaron (o que ya descansó)
const REST_AGAIN = 400 // descansar dos noches seguidas
const CROSS = 50       // cruce entre divisiones (cuando se permiten)

/** Un grupo (la categoría completa o una división). */
function pairGroup(ids: Id[], history: SeasonHistory, divisionOf: Map<Id, Id>, rng: () => number): PairingResult {
  if (ids.length < 2) return { pairs: [], rests: [...ids] }
  const nodes = ids.length % 2 ? [...ids, REST] : [...ids]
  const n = nodes.length

  const times = (a: Id, b: Id) =>
    a === REST ? history.rested.get(b) || 0
      : b === REST ? history.rested.get(a) || 0
        : history.met.get(key(a, b)) || 0

  // Nivel de la vuelta: lo mínimo que se ha repetido cualquier cruce.
  let level = Infinity
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) level = Math.min(level, times(nodes[i], nodes[j]))

  const baseCost = (a: Id, b: Id) => {
    let c = MEET * times(a, b)
    if (a === REST || b === REST) {
      if (history.restedLast.has(a === REST ? b : a)) c += REST_AGAIN
    } else if ((divisionOf.get(a) || '') !== (divisionOf.get(b) || '')) {
      c += CROSS
    }
    return c
  }

  let fallback: number[][] | null = null
  const attempts = n > 16 ? 6 : 24
  for (let attempt = 0; attempt < attempts; attempt++) {
    const noise = new Map<string, number>()
    const cost: Cost = (i, j) => {
      const k = `${i}|${j}`
      if (!noise.has(k)) noise.set(k, rng())
      return baseCost(nodes[i], nodes[j]) + (noise.get(k) as number)
    }
    const matching = minCostMatching(n, cost)
    if (!fallback) fallback = matching

    // Una noche hacia adelante: lo que queda de la vuelta debe poder jugarse.
    const chosen = new Set(matching.map(([i, j]) => key(nodes[i], nodes[j])))
    const remaining = (i: number, j: number) =>
      times(nodes[i], nodes[j]) === level && !chosen.has(key(nodes[i], nodes[j]))
    let anyLeft = false
    for (let i = 0; i < n && !anyLeft; i++) for (let j = i + 1; j < n && !anyLeft; j++) anyLeft = remaining(i, j)
    if (!anyLeft || hasPerfectMatching(n, remaining)) { fallback = matching; break }
  }

  const pairs: Pairing[] = []
  const rests: Id[] = []
  ;(fallback || []).forEach(([i, j]) => {
    const a = nodes[i]
    const b = nodes[j]
    if (a === REST) { rests.push(b); return }
    if (b === REST) { rests.push(a); return }
    // Local el que menos veces lo ha sido.
    const ha = history.home.get(a) || 0
    const hb = history.home.get(b) || 0
    pairs.push(ha <= hb ? { home: a, away: b } : { home: b, away: a })
  })
  return { pairs, rests }
}

/**
 * Cruces sugeridos para los equipos libres de una categoría.
 * `byDivision`: cada división juega dentro de sí misma.
 */
export function suggestPairings({ teams, past, byDivision = false, rng = Math.random }: {
  teams: PairTeam[]
  past: PastMatch[]
  byDivision?: boolean
  rng?: () => number
}): PairingResult {
  const ids = teams.map(t => String(t.id))
  const history = seasonHistory(ids, past)
  const divisionOf = new Map(teams.map(t => [String(t.id), t.division == null ? '' : String(t.division)]))

  const groups = new Map<Id, Id[]>()
  ids.forEach(id => {
    const g = byDivision ? divisionOf.get(id) || '' : ''
    groups.set(g, [...(groups.get(g) || []), id])
  })

  const result: PairingResult = { pairs: [], rests: [] }
  groups.forEach(group => {
    const r = pairGroup(group, history, divisionOf, rng)
    result.pairs.push(...r.pairs)
    result.rests.push(...r.rests)
  })
  return result
}

/** ¿Ya hubo cruces entre divisiones? (para decidir el valor inicial del interruptor). */
export function hasCrossDivisionHistory(teams: PairTeam[], past: PastMatch[]) {
  const divisionOf = new Map(teams.map(t => [String(t.id), t.division == null ? '' : String(t.division)]))
  return past.some(m => divisionOf.has(m.home) && divisionOf.has(m.away) && divisionOf.get(m.home) !== divisionOf.get(m.away))
}

/**
 * Qué tan tarde suele jugar cada equipo: 0 = siempre el primer horario de
 * la noche, 1 = siempre el último. Sin historial, 0.5.
 * `past` trae TODOS los partidos de cada noche (todas las categorías).
 */
export function lateness(past: { night: Id; hour?: string | null; home: Id; away: Id }[]): Map<Id, number> {
  const hoursByNight = new Map<Id, string[]>()
  past.forEach(m => {
    const h = (m.hour || '').slice(0, 5)
    if (!h) return
    const list = hoursByNight.get(m.night) || []
    if (!list.includes(h)) list.push(h)
    hoursByNight.set(m.night, list)
  })
  hoursByNight.forEach(list => list.sort())

  const sum = new Map<Id, { total: number; n: number }>()
  past.forEach(m => {
    const h = (m.hour || '').slice(0, 5)
    const list = hoursByNight.get(m.night)
    if (!h || !list || list.length < 2) return
    const value = list.indexOf(h) / (list.length - 1)
    ;[m.home, m.away].forEach(id => {
      const s = sum.get(id) || { total: 0, n: 0 }
      s.total += value
      s.n += 1
      sum.set(id, s)
    })
  })
  const out = new Map<Id, number>()
  sum.forEach((s, id) => out.set(id, s.total / s.n))
  return out
}

/** Ordena los cruces para asignar horario: primero los que suelen jugar tarde. */
export function orderForSlots<T extends { home: Id; away: Id }>(pairs: T[], late: Map<Id, number>): T[] {
  const score = (p: T) => ((late.get(p.home) ?? 0.5) + (late.get(p.away) ?? 0.5)) / 2
  return [...pairs].sort((a, b) => score(b) - score(a))
}
