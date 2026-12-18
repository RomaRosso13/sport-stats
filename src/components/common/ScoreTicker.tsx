import { Link } from "react-router-dom"
import { useTickerMatches } from "../../hooks/useTickerMatches"
import { useFavoriteTeam } from "../../hooks/useFavoriteTeam"
import type { TickerMatch } from "../../hooks/useTickerMatches"
import { isMatchLive } from "../../utils/liveMatch"
import "./ScoreTicker.css"

/**
 * Rediseño 2027 · Cinta de marcadores (la idea de la dirección A).
 * Banda oscura arriba del Header con los partidos de la jornada actual
 * desfilando. Se pausa al pasar el cursor o al enfocar con teclado, y con
 * "reducir movimiento" se vuelve una fila que se desplaza a mano.
 */

function Item({ m, slug, hidden, fav }: { m: TickerMatch; slug: string; hidden?: boolean; fav?: boolean }) {
  const finished = m.status === "Terminado"
  const review = m.status === "Por aprobar"
  const postponed = m.status === "Pospuesto"
  const live = !postponed && isMatchLive(m)
  const played = (finished || review || live) && m.local_points != null && m.visit_points != null
  const aWon = finished && m.local_points > m.visit_points
  const bWon = finished && m.visit_points > m.local_points
  const tag = finished ? ((m as { forfeit?: string | null }).forfeit ? "Forfeit" : "Final") : postponed ? "Pospuesto" : live ? "En vivo" : review ? "Por aprobar" : (m.hour || "").slice(0, 5) || "Hoy"

  return (
    <Link
      to={`/${slug}/partido/${m.id}`}
      className={`fs-tk-item ${fav ? "is-fav" : ""} ${live ? "is-live" : ""}`}
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
    >
      {fav && <span className="fs-tk-fav" aria-label="Mi equipo">★</span>}
      <span className={`fs-tk-tag ${finished ? "" : live ? "is-live" : "is-upcoming"}`}>{live && <span className="fs-live fs-tk-dot" aria-hidden="true" />}{tag}</span>
      {m.categoryName && <span className="fs-tk-cat">{m.categoryName}</span>}
      <span className={bWon ? "fs-tk-loss" : ""}>{m.local_team.name}</span>
      <span className="fs-tk-score">
        {played ? <><b className={bWon ? "fs-tk-loss" : ""}>{m.local_points}</b>–<b className={aWon ? "fs-tk-loss" : ""}>{m.visit_points}</b></> : "vs"}
      </span>
      <span className={aWon ? "fs-tk-loss" : ""}>{m.visit_team.name}</span>
    </Link>
  )
}

export default function ScoreTicker({ leagueSlug }: { leagueSlug: string }) {
  const { matches: all, isToday } = useTickerMatches()
  const { isFavorite } = useFavoriteTeam()
  if (!all.length) return null

  // Mejoras · A1: los partidos de mi equipo van primero en la cinta.
  const isFav = (m: TickerMatch) => isFavorite(m.local_team.id) || isFavorite(m.visit_team.id)
  const matches = [...all.filter(isFav), ...all.filter(m => !isFav(m))]

  // Con pocos partidos se repite la lista para que la cinta no quede con huecos.
  const reps = Math.max(1, Math.ceil(6 / matches.length))
  const base = Array.from({ length: reps }, () => matches).flat()
  // Duración proporcional: siempre la misma velocidad sin importar cuántos haya.
  const duration = `${Math.max(20, base.length * 6)}s`

  return (
    <section className="fs-ticker" aria-label={isToday ? "Marcadores de hoy" : "Marcadores de la jornada"}>
      <span className="fs-ticker-label">
        {isToday && <span className="fs-live" aria-hidden="true" />}
        {isToday ? "Hoy" : "Jornada"}
      </span>
      <div className="fs-ticker-viewport">
        <div className="fs-ticker-track" style={{ animationDuration: duration }}>
          {base.map((m, i) => <Item key={`a-${m.id}-${i}`} m={m} slug={leagueSlug} hidden={i >= matches.length} fav={isFav(m)} />)}
          {base.map((m, i) => <Item key={`b-${m.id}-${i}`} m={m} slug={leagueSlug} hidden fav={isFav(m)} />)}
        </div>
      </div>
    </section>
  )
}
