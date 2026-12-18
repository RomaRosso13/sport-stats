import { useEffect, useState } from 'react'

import { getSeasonResultsByLeague } from '../../services/history.service.js'
import type { SeasonResult } from '../../utils/history'

// Mejoras · A8 — temporadas cerradas de la liga (vacío si falla o no hay).
export function useSeasonResults(leagueId: number | string | null | undefined) {
  const [results, setResults] = useState<SeasonResult[]>([])
  useEffect(() => {
    if (!leagueId) return
    let alive = true
    getSeasonResultsByLeague(leagueId)
      .then(rows => { if (alive) setResults((rows || []) as SeasonResult[]) })
      .catch(err => console.error(err))
    return () => { alive = false }
  }, [leagueId])
  return results
}
