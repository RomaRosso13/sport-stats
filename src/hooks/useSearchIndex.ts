import { useEffect, useState } from "react"
import { useCategory } from "../context/CategoryContext"
import { getTeamsByCategoryIds } from "../services/team.service"
import { getMatchDaysByCategoryIds } from "../services/matchday.service"
import { getMatchesByMatchDayIds } from "../services/match.service"

/**
 * Mejoras · A6 — Búsqueda global.
 * Junta equipos, jugadores y partidos de TODAS las categorías de la
 * temporada elegida. Solo carga cuando `enabled` (al abrir el buscador o
 * pasar el mouse por el botón), son 3 consultas y pasan por la caché en
 * memoria de los services.
 */

type CategoryRow = { id: string | number; name: string; type?: string | null }
type MatchdayRow = { id: string | number; name?: string | null; date: string | null; category_id: string | number }

export type SearchTeam = {
  id: string | number
  name: string
  logo_url?: string | null
  primary_color?: string | null
  category_id: string | number
  categoryName: string
}

export type SearchPlayer = {
  id: string | number
  name: string
  number?: number | string | null
  position?: string | null
  image_url?: string | null
  team: SearchTeam
}

export type SearchMatch = {
  id: string | number
  date: string | null
  hour?: string | null
  status?: string | null
  local_points?: number | null
  visit_points?: number | null
  local_team: { id: string | number; name: string; logo_url?: string | null }
  visit_team: { id: string | number; name: string; logo_url?: string | null }
  matchdayName?: string | null
  category_id: string | number
  categoryName: string
}

export type SearchIndex = {
  teams: SearchTeam[]
  players: SearchPlayer[]
  matches: SearchMatch[]
}

type State = { key: string; index: SearchIndex | null; error: boolean }

const EMPTY: SearchIndex = { teams: [], players: [], matches: [] }

export function useSearchIndex(enabled: boolean) {
  const { categories } = useCategory()
  const cats: CategoryRow[] = categories || []
  const ids = cats.map(c => c.id)
  const key = [...ids].map(String).sort().join(",")
  const [state, setState] = useState<State>({ key: "", index: null, error: false })

  useEffect(() => {
    if (!enabled || !key || state.key === key) return
    let alive = true

    async function load() {
      try {
        const catName = new Map(cats.map(c => [String(c.id), c.name]))
        const [teamRows, matchdays] = await Promise.all([
          getTeamsByCategoryIds(ids),
          getMatchDaysByCategoryIds(ids)
        ])

        const teams: SearchTeam[] = []
        const players: SearchPlayer[] = []
        for (const t of teamRows || []) {
          if (t.active === false) continue
          const team: SearchTeam = {
            id: t.id,
            name: t.name,
            logo_url: t.logo_url,
            primary_color: t.primary_color,
            category_id: t.category_id,
            categoryName: catName.get(String(t.category_id)) || ""
          }
          teams.push(team)
          for (const p of t.Player || []) {
            if (p.active === false || !p.name) continue
            players.push({ id: p.id, name: p.name, number: p.number, position: p.position, image_url: p.image_url, team })
          }
        }

        const mdById = new Map(((matchdays || []) as MatchdayRow[]).map(md => [String(md.id), md]))
        const matchRows = mdById.size ? await getMatchesByMatchDayIds([...mdById.keys()]) : []
        const matches: SearchMatch[] = (matchRows || [])
          .filter(m => m.local_team && m.visit_team)
          .map(m => {
            const md = mdById.get(String(m.matchday_id))
            return {
              id: m.id,
              date: m.date || md?.date || null,
              hour: m.hour,
              status: m.status,
              local_points: m.local_points,
              visit_points: m.visit_points,
              local_team: m.local_team,
              visit_team: m.visit_team,
              matchdayName: md?.name,
              category_id: md?.category_id,
              categoryName: catName.get(String(md?.category_id)) || ""
            }
          })

        if (alive) setState({ key, index: { teams, players, matches }, error: false })
      } catch (err) {
        console.error(err)
        if (alive) setState({ key, index: EMPTY, error: true })
      }
    }

    load()
    return () => { alive = false }
    // `ids`/`cats` cambian de identidad en cada render; `key` los resume.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key])

  const ready = state.key === key && state.index !== null
  return {
    index: ready ? state.index : null,
    loading: enabled && !!key && !ready,
    error: ready && state.error,
    hasCategories: !!key
  }
}
