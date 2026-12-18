// Lógica pura (sin Supabase) para el Asistente de Torneo — separada de la
// página para poder probarla/leerla sin todo el ruido de fetch/estado de
// React. Todo recibe y regresa objetos Team completos (no solo ids) para
// que el llamador no tenga que hacer un segundo mapeo.

export function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Reparte equipos en `numGroups` grupos lo más parejos posible (orden
// aleatorio). Regresa un arreglo de arreglos de equipos — el índice define
// a qué grupo pertenece cada subarreglo.
export function distributeTeamsIntoGroups(teams, numGroups) {
  const shuffled = shuffle(teams)
  const groups = Array.from({ length: numGroups }, () => [])
  shuffled.forEach((team, i) => groups[i % numGroups].push(team))
  return groups
}

// Rondas de todos contra todos (método del círculo): en cada ronda cada
// equipo juega una vez (con número impar, uno descansa). Tomar las primeras
// k rondas da a cada equipo k rivales distintos.
function circleRounds(teams) {
  const list = teams.length % 2 ? [...teams, null] : [...teams]
  const n = list.length
  const rounds = []
  for (let r = 0; r < n - 1; r++) {
    const round = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]
      const b = list[n - 1 - i]
      if (a && b) round.push([a, b])
    }
    rounds.push(round)
    list.splice(1, 0, list.pop()) // rota todos menos el primero
  }
  return rounds
}

// Arma los partidos de un grupo para que cada equipo llegue a
// `targetPerTeam` partidos sin repetir rival; si el grupo es chico y no
// alcanzan rivales distintos para llegar a esa meta, repite enfrentamientos
// (marcados con `repeat: true`) hasta completarla. Mejoras · E1: antes se
// elegían parejas al azar y ~1 de cada 4 veces algún equipo se quedaba con
// menos partidos; ahora se arma por rondas.
export function generateGroupMatchups(teams, targetPerTeam) {
  if (teams.length < 2) return []

  const count = new Map(teams.map(t => [t.id, 0]))
  const used = new Set()
  const key = (a, b) => [String(a.id), String(b.id)].sort().join('|')
  const selected = []
  const add = (a, b, repeat) => {
    selected.push({ a, b, repeat })
    count.set(a.id, count.get(a.id) + 1)
    count.set(b.id, count.get(b.id) + 1)
    used.add(key(a, b))
  }
  const needs = t => count.get(t.id) < targetPerTeam

  // 1) Rondas completas, en orden aleatorio de equipos.
  circleRounds(shuffle(teams)).forEach(round => {
    round.forEach(([a, b]) => { if (needs(a) && needs(b)) add(a, b, false) })
  })

  // 2) Si alguien sigue corto (grupos impares), rivales nuevos que también
  //    necesiten partido.
  let progress = true
  while (progress) {
    progress = false
    const short = teams.filter(needs).sort((x, y) => count.get(x.id) - count.get(y.id))
    for (const a of short) {
      const b = short.find(o => o !== a && needs(a) && needs(o) && !used.has(key(a, o)))
      if (b) { add(a, b, false); progress = true; break }
    }
  }

  // 3) Último recurso: repetir rival.
  let guard = 0
  while (teams.some(needs) && guard < 300) {
    guard++
    const needMore = teams.filter(needs).sort((x, y) => count.get(x.id) - count.get(y.id))
    if (needMore.length < 2) break // a un equipo ya no le queda con quién jugar
    add(needMore[0], needMore[1], true)
  }

  return selected
}

// A partir de los partidos de la ronda 1 (arreglo de [a, b]), arma las
// rondas siguientes (vacías, "por definir") hasta llegar a 1 solo partido.
// Sirve solo para mostrar la forma completa del bracket en la vista previa
// — las rondas después de la 1 no se guardan en la base hasta que se sepan
// los resultados (ver nota en TournamentWizard.tsx).
export function buildRoundsCascade(round1) {
  const rounds = [round1]
  let count = round1.length
  while (count > 1) {
    count = Math.ceil(count / 2)
    rounds.push(Array.from({ length: count }, () => null))
  }
  return rounds
}

export function roundLabelForDepth(totalRounds, roundIndex) {
  const fromEnd = totalRounds - roundIndex
  if (fromEnd === 1) return 'Final'
  if (fromEnd === 2) return 'Semifinal'
  if (fromEnd === 3) return 'Cuartos'
  return `Ronda ${roundIndex + 1}`
}

// Bracket combinado: todos los clasificados de todos los grupos se mezclan
// en un solo bracket, sembrado mejor-vs-peor (para no topar a los 2
// favoritos antes de la final). `divisions[].teams` debe venir ordenado por
// la tabla de cada grupo.
//
// Mejoras · E1 — si los clasificados no alcanzan una llave completa (2, 4,
// 8…), entran los mejores del siguiente lugar (los "mejores segundos")
// hasta completarla. `rankCandidates` ordena a esos candidatos de distintos
// grupos (mejor primero); los que entran así van al final de la siembra.
export function buildCombinedBracket(divisions, perGroup, rankCandidates = list => list) {
  const groupOf = new Map()
  divisions.forEach(d => d.teams.forEach(t => groupOf.set(t.id, d.id)))

  const qualified = divisions.flatMap(d => d.teams.slice(0, perGroup))
  const wildcards = []
  if (qualified.length > 1) {
    let target = 2
    while (target < qualified.length) target *= 2
    for (let place = perGroup; qualified.length + wildcards.length < target; place++) {
      const candidates = divisions.map(d => d.teams[place]).filter(Boolean)
      if (!candidates.length) break
      const need = target - qualified.length - wildcards.length
      wildcards.push(...rankCandidates(candidates).slice(0, need))
    }
  }

  const all = [...qualified, ...wildcards]
  const seeded = []
  const half = Math.ceil(all.length / 2)
  for (let i = 0; i < half; i++) {
    seeded.push(all[i])
    if (all[all.length - 1 - i] !== all[i]) seeded.push(all[all.length - 1 - i])
  }
  const round1 = []
  for (let i = 0; i < seeded.length; i += 2) {
    if (seeded[i + 1]) round1.push([seeded[i], seeded[i + 1]])
  }

  // Que nadie empiece contra alguien de su mismo grupo si se puede evitar.
  const sameGroup = ([a, b]) => groupOf.get(a.id) === groupOf.get(b.id)
  round1.forEach((pair, i) => {
    if (!sameGroup(pair)) return
    for (let j = 0; j < round1.length; j++) {
      if (j === i) continue
      const swapped = [[pair[0], round1[j][1]], [round1[j][0], pair[1]]]
      if (!sameGroup(swapped[0]) && !sameGroup(swapped[1])) {
        round1[i] = swapped[0]
        round1[j] = swapped[1]
        return
      }
    }
  })

  return { round1, size: all.length, wildcards }
}

// Cruce de grupos: `pairings` es { [divisionId]: otherDivisionId | null }.
// Cada cruce (o cada grupo sin pareja) produce su PROPIO bracket
// independiente — no se mezclan entre sí.
export function buildCrossoverBrackets(divisions, pairings, perGroup) {
  const handled = new Set()
  const brackets = []

  divisions.forEach(d => {
    if (handled.has(d.id)) return
    const dQualified = d.teams.slice(0, perGroup)
    const partnerId = pairings[d.id]
    const partner = partnerId && divisions.find(od => od.id === partnerId)

    let round1 = []
    let label = d.name
    let size = dQualified.length

    if (partner) {
      const pQualified = partner.teams.slice(0, perGroup)
      size += pQualified.length
      label = `${d.name} y ${partner.name}`
      round1 = perGroup >= 2
        ? [[dQualified[0], pQualified[1]], [pQualified[0], dQualified[1]]]
        : [[dQualified[0], pQualified[0]]]
      handled.add(partner.id)
    } else if (dQualified.length >= 2) {
      round1 = [[dQualified[0], dQualified[1]]]
    }

    handled.add(d.id)
    if (round1.length === 0) return // no hay suficientes clasificados para armar un partido

    brackets.push({ divisionId: d.id, label, size, round1 })
  })

  return brackets
}
