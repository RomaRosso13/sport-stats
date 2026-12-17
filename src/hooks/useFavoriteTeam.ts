import { useCallback, useSyncExternalStore } from "react"
import { useOptionalLeague } from "../context/LeagueContext"

/**
 * Mejoras · A1 "Seguir a mi equipo".
 * El aficionado elige un equipo favorito por liga, sin cuenta: se guarda en
 * localStorage. Con eso el sitio abre en la categoría de su equipo, el
 * Inicio le muestra la franja "Mi equipo", la cinta pone sus partidos
 * primero y sus partidos se resaltan en todas las listas.
 */

export type FavoriteTeam = {
  id: string | number
  name: string
  primary_color?: string | null
  category_id?: string | number | null
}

const PREFIX = "flagstats-fav-team:"
const EVENT = "flagstats-fav-team"

function keyFor(leagueId: string | number) {
  return `${PREFIX}${leagueId}`
}

export function readFavoriteTeam(leagueId: string | number | null | undefined): FavoriteTeam | null {
  if (leagueId == null) return null
  try {
    const raw = localStorage.getItem(keyFor(leagueId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && parsed.id != null ? parsed : null
  } catch {
    return null
  }
}

function writeFavoriteTeam(leagueId: string | number, team: FavoriteTeam | null) {
  try {
    if (team) {
      const { id, name, primary_color = null, category_id = null } = team
      localStorage.setItem(keyFor(leagueId), JSON.stringify({ id, name, primary_color, category_id }))
    } else {
      localStorage.removeItem(keyFor(leagueId))
    }
  } catch {
    // Modo privado / almacenamiento lleno: simplemente no se recuerda.
  }
  window.dispatchEvent(new Event(EVENT))
}

// Mismo valor serializado = misma referencia (useSyncExternalStore lo exige).
const snapshotCache = new Map<string, { raw: string | null; value: FavoriteTeam | null }>()

function getSnapshot(leagueId: string | number | null | undefined): FavoriteTeam | null {
  if (leagueId == null) return null
  const k = keyFor(leagueId)
  let raw: string | null = null
  try { raw = localStorage.getItem(k) } catch { raw = null }
  const cached = snapshotCache.get(k)
  if (cached && cached.raw === raw) return cached.value
  const value = readFavoriteTeam(leagueId)
  snapshotCache.set(k, { raw, value })
  return value
}

function subscribe(onChange: () => void) {
  // "storage" llega cuando se cambia en otra pestaña; EVENT en esta.
  window.addEventListener("storage", onChange)
  window.addEventListener(EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(EVENT, onChange)
  }
}

export function useFavoriteTeam() {
  const leagueId = useOptionalLeague()?.league?.id ?? null
  const favorite = useSyncExternalStore(subscribe, () => getSnapshot(leagueId), () => null)

  const follow = useCallback((team: FavoriteTeam) => {
    if (leagueId != null) writeFavoriteTeam(leagueId, team)
  }, [leagueId])

  const unfollow = useCallback(() => {
    if (leagueId != null) writeFavoriteTeam(leagueId, null)
  }, [leagueId])

  const isFavorite = useCallback(
    (teamId: string | number | null | undefined) => favorite != null && teamId != null && String(favorite.id) === String(teamId),
    [favorite]
  )

  return { favorite, follow, unfollow, isFavorite }
}
