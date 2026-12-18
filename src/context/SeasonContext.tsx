import { createContext, useContext, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'

import { getLeagueBySlug } from '../services/league.service'
import { getActiveSeasonsByLeagueId } from '../services/season.service'
import { pickSavedSeason } from '../utils/seasonNav'

const SeasonContext = createContext(null)

export function SeasonProvider({ children }) {
  const [seasons, setSeasons] = useState([])
  const [season, setSeason] = useState(null)
  const [loading, setLoading] = useState(true)

  const { leagueSlug } = useParams()

  // 1️⃣ Cargar seasons SOLO cuando cambia la liga
  useEffect(() => {
    if (!leagueSlug) return

    async function loadSeasons() {
      try {
        setLoading(true)

        const league = await getLeagueBySlug(leagueSlug)
        const seasonsData = await getActiveSeasonsByLeagueId(league.id)

        setSeasons(seasonsData)

        if (seasonsData.length > 0) {
          const savedSeasonId = localStorage.getItem(
            `activeSeason:${leagueSlug}`
          )

          // El id se guarda como texto: se compara como texto (antes nunca
          // coincidía y siempre se abría la primera temporada).
          const savedSeason = pickSavedSeason(seasonsData, savedSeasonId)

          // ⚠️ CLAVE: nunca dejar season en null si hay seasons.
          // Sin temporada guardada se abre la más reciente.
          setSeason(prevSeason =>
            savedSeason ||
            (prevSeason && seasonsData.find(s => String(s.id) === String(prevSeason.id))) ||
            seasonsData[seasonsData.length - 1]
          )
        } else {
          setSeason(null)
        }

      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    loadSeasons()
  }, [leagueSlug])

  // 2️⃣ Persistir season activa
  useEffect(() => {
    if (season && leagueSlug) {
      localStorage.setItem(
        `activeSeason:${leagueSlug}`,
        season.id
      )
    }
  }, [season, leagueSlug])

  return (
    <SeasonContext.Provider
      value={{ seasons, season, setSeason, loading }}
    >
      {children}
    </SeasonContext.Provider>
  )
}

/** Igual que useSeason pero sin error fuera del proveedor (p. ej. /_ui). */
export function useOptionalSeason() {
  return useContext(SeasonContext)
}

export function useSeason() {
  const context = useContext(SeasonContext)
  if (!context) {
    throw new Error('useSeason debe usarse dentro de SeasonProvider')
  }
  return context
}
