// Agrupa partidos consecutivos con la misma fecha (ya vienen ordenados):
// [{ date, matchday, games }]. Lo usan los módulos de Inicio con DateRail.
type Game = { date?: string | null; matchday?: string | null }

export function groupGamesByDate<T extends Game>(games: T[]) {
  const groups: { date: string | null | undefined; matchday: string | null | undefined; games: T[] }[] = []
  games.forEach(g => {
    const last = groups[groups.length - 1]
    if (last && last.date === g.date) last.games.push(g)
    else groups.push({ date: g.date, matchday: g.matchday, games: [g] })
  })
  return groups
}
