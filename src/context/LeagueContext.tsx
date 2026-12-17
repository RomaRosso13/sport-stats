import { createContext, useContext, useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import { getLeagueBySlug } from "../services/league.service"
import { applyAccentColor } from "../utils/applyAccentColor"
import { applyLeagueBranding } from "../utils/applyLeagueBranding"
import { applyLeagueTheme, initialsFaviconSvg, normalizeTheme } from "../utils/leagueTheme"
import { useOptionalTheme } from "./ThemeContext"

const LeagueContext = createContext(null)

export function LeagueProvider({ children }) {
  const { leagueSlug } = useParams()
  const [league, setLeague] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!leagueSlug) return
    loadLeague()
  }, [leagueSlug])

  async function loadLeague() {
    try {
      setLoading(true)
      const leagueData = await getLeagueBySlug(leagueSlug)
      setLeague(leagueData)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // Quien guarda un cambio en la liga (Configuración General: criterios de
  // desempate, módulos del Inicio, nombres de estadísticas, etc.) ya invalida
  // la caché de getLeagueBySlug desde el service, pero este contexto solo
  // vuelve a pedir los datos cuando cambia leagueSlug — sin esto, el resto de
  // la app (ej. Inicio) seguiría viendo el `league` viejo en memoria hasta
  // recargar la página. Se llama justo después de guardar para refrescarlo
  // al instante, sin esperar a un refresh manual.
  function refreshLeague() {
    return loadLeague()
  }

  useEffect(() => {
    applyAccentColor(league?.primary_color)
  }, [league?.primary_color])

  // Mejoras · B1.1 — identidad completa (fondo, letra, esquinas, números…).
  const themeKey = JSON.stringify(league?.theme ?? null)
  const themeCtx = useOptionalTheme()
  const setLeagueThemeDefault = themeCtx?.setLeagueThemeDefault
  useEffect(() => {
    applyLeagueTheme(league)
    setLeagueThemeDefault?.(league && normalizeTheme(league.theme).background === 'tinta' ? 'dark' : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league?.id, league?.primary_color, themeKey, setLeagueThemeDefault])

  // Al salir de la liga (p. ej. a la portada de FlagStats) se quita su identidad.
  useEffect(() => () => {
    applyLeagueTheme(null)
    setLeagueThemeDefault?.(null)
  }, [setLeagueThemeDefault])

  useEffect(() => {
    // Sin logo propio, la pestaña muestra las iniciales con los colores de la liga.
    const fallbackIcon = league?.name ? initialsFaviconSvg(league.name, league, normalizeTheme(league.theme)) : null
    applyLeagueBranding(league?.name, league?.image_url || fallbackIcon)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league?.name, league?.image_url, league?.primary_color, themeKey])

  return (
    <LeagueContext.Provider value={{ league, loading, refreshLeague }}>
      {children}
    </LeagueContext.Provider>
  )
}

export function useLeague() {
  const context = useContext(LeagueContext)
  if (!context) {
    throw new Error("useLeague debe usarse dentro de LeagueProvider")
  }
  return context
}

// Igual que useLeague pero sin error fuera de una liga (p. ej. el
// playground /_ui, que dibuja ScoreLine sin LeagueProvider).
export function useOptionalLeague() {
  return useContext(LeagueContext)
}
