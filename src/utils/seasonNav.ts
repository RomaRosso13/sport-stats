/**
 * Apoyo para el selector de temporada: cuál es la temporada "actual" de cada
 * circuito. Las temporadas llegan ordenadas por fecha de creación (la más
 * nueva al final). Dos temporadas sin circuito cuentan como el mismo circuito.
 */
export type SeasonLike = { id: number | string; name: string; circuit?: string | null; created_at?: string | null }

const circuitOf = (s: SeasonLike) => (s.circuit || '').trim().toLowerCase()

/** La temporada más reciente del mismo circuito que `season`. */
export function latestSeasonFor<T extends SeasonLike>(season: T, seasons: T[]): T | null {
  const same = seasons.filter(s => circuitOf(s) === circuitOf(season))
  if (!same.length) return null
  return same.reduce((latest, s) => ((s.created_at || '') >= (latest.created_at || '') ? s : latest))
}

export function seasonMeta(season: SeasonLike, seasons: SeasonLike[]) {
  const latest = latestSeasonFor(season, seasons)
  return { isLatest: !latest || String(latest.id) === String(season.id) }
}

/** Temporada guardada en el navegador (el id se guarda como texto). */
export function pickSavedSeason<T extends SeasonLike>(seasons: T[], savedId: string | null): T | undefined {
  if (savedId == null) return undefined
  return seasons.find(s => String(s.id) === String(savedId))
}
