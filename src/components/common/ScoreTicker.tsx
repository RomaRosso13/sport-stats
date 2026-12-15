import { Link } from "react-router-dom"
import { useTickerMatches } from "../../hooks/useTickerMatches"
import type { TickerMatch } from "../../hooks/useTickerMatches"
import "./ScoreTicker.css"

/**
 * Rediseño 2027 · Cinta de marcadores (la idea de la dirección A).
 * Banda oscura arriba del Header con los partidos de la jornada actual
 * desfilando. Se pausa al pasar el cursor o al enfocar con teclado, y con
 * "reducir movimiento" se vuelve una fila que se desplaza a mano.
 */

function Item({ m, slug, hidden }: { m: TickerMatch; slug: string; hidden?: boolean }) {
  const finished = m.status === "Terminado"
  const review = m.status === "Por aprobar"
  const played = (finished || review) && m.local_points != null && m.visit_points != null
  const aWon = finished && m.local_points > m.visit_points
  const bWon = finished && m.visit_points > m.local_points
  const tag = finished ? "Final" : review ? "Por aprobar" : (m.hour || "").slice(0, 5) || "Hoy"

  return (
    <Link
      to={`/${slug}/partido/${m.id}`}
      className="fs-tk-item"
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
    >
      <span className={`fs-tk-tag ${finished ? "" : "is-upcoming"}`}>{tag}</span>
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
  const { matches, isToday } = useTickerMatches()
  if (!matches.length) return null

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
          {base.map((m, i) => <Item key={`a-${m.id}-${i}`} m={m} slug={leagueSlug} hidden={i >= matches.length} />)}
          {base.map((m, i) => <Item key={`b-${m.id}-${i}`} m={m} slug={leagueSlug} hidden />)}
        </div>
      </div>
    </section>
  )
}
