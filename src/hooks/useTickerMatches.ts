import { useEffect, useState } from "react"
import { useCategory } from "../context/CategoryContext"
import { getMatchDaysByCategoryIds } from "../services/matchday.service"
import { getMatchesByMatchDayIds } from "../services/match.service"
import { subscribeMatchdays } from "../services/live.service"

/**
 * Partidos para la cinta de marcadores del Header (rediseño 2027).
 *
 * Toma la jornada de HOY si hay; si no, la última que ya se jugó; si la
 * temporada no ha empezado, la próxima. Son solo 2 consultas y ambas pasan
 * por la caché en memoria de los services (1 min), así que navegar entre
 * páginas no vuelve a pedirlas a Supabase.
 */

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

type TeamRef = { id: string | number; name: string; logo_url?: string | null; primary_color?: string | null }
type MatchdayRow = { id: string | number; date: string | null; category_id: string | number }
type CategoryRow = { id: string | number; name: string }

export type TickerMatch = {
  id: string | number
  matchday_id: string | number
  status?: string | null
  hour?: string | null
  local_team: TeamRef
  visit_team: TeamRef
  local_points?: number | null
  visit_points?: number | null
  live_since?: string | null
  categoryName?: string
}

type State = { key: string; matches: TickerMatch[]; date: string | null }

export function useTickerMatches() {
  const { categories } = useCategory()
  const cats: CategoryRow[] = categories || []
  const ids = cats.map(c => c.id)
  const key = [...ids].sort().join(",")
  const [state, setState] = useState<State>({ key: "", matches: [], date: null })

  useEffect(() => {
    if (!key) return
    let alive = true

    async function load() {
      try {
        const mds: MatchdayRow[] = (await getMatchDaysByCategoryIds(ids)) || []
        if (!mds.length) {
          if (alive) setState({ key, matches: [], date: null })
          return
        }

        const today = todayKey()
        const dates = [...new Set(mds.map(m => m.date).filter(Boolean))].sort()
        const chosen = dates.includes(today)
          ? today
          : [...dates].reverse().find(d => d < today) ?? dates.find(d => d > today) ?? null

        const dayMds = mds.filter(m => m.date === chosen)
        const catName = new Map(cats.map(c => [c.id, c.name]))
        const mdCat = new Map(dayMds.map(m => [m.id, catName.get(m.category_id)]))

        const matches: TickerMatch[] = dayMds.length ? (await getMatchesByMatchDayIds(dayMds.map(m => m.id))) || [] : []
        if (!alive) return
        setState({
          key,
          date: chosen,
          matches: matches
            .filter(m => m.local_team && m.visit_team)
            .map(m => ({ ...m, categoryName: mdCat.get(m.matchday_id) }))
        })
      } catch (err) {
        console.error(err)
      }
    }

    load()
    return () => { alive = false }
    // `ids` y `categories` cambian juntos con `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Mejoras · A2: los marcadores de la jornada se actualizan en tiempo real.
  const mdIdsKey = [...new Set(state.matches.map(m => String(m.matchday_id)))].sort().join(",")
  useEffect(() => {
    if (!mdIdsKey) return
    return subscribeMatchdays(mdIdsKey.split(","), row => {
      setState(prev => ({
        ...prev,
        matches: prev.matches.map(m => (String(m.id) === String(row.id)
          ? { ...m, status: row.status, local_points: row.local_points, visit_points: row.visit_points, live_since: row.live_since, hour: row.hour }
          : m))
      }))
    })
  }, [mdIdsKey])

  // Si cambian las categorías (otra temporada) no se muestran los partidos viejos.
  const fresh = state.key === key
  return {
    matches: fresh ? state.matches : [],
    date: fresh ? state.date : null,
    isToday: fresh && state.date === todayKey()
  }
}
