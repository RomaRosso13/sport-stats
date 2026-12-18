import type { CSSProperties } from "react"
import { PLAY_LABELS } from "../../utils/liveMatch"
import type { MatchPlay } from "../../utils/liveMatch"
import { getContrastText, isValidHex } from "../../utils/colorMath"
import "./PlayByPlay.css"

/**
 * Mejoras · B5 — Jugada por jugada (lo que se capturó en el modo cancha).
 * La más reciente arriba, agrupadas por tiempo, con el marcador después de
 * cada jugada.
 */

type Team = { id: number | string; name: string; primary_color?: string | null }

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })

function teamStyle(team: Team, fallback: string) {
  const bg = isValidHex(team.primary_color ?? undefined) ? (team.primary_color as string) : fallback
  return { "--pbp-bg": bg, "--pbp-fg": getContrastText(bg) } as CSSProperties
}

export default function PlayByPlay({ plays, localTeam, visitTeam, live }: {
  plays: MatchPlay[]
  localTeam: Team
  visitTeam: Team
  live?: boolean
}) {
  if (!plays.length) {
    return live ? <p className="pbp-empty">Todavía no hay anotaciones. Aquí aparecerán al momento.</p> : null
  }

  const ordered = [...plays].reverse()
  const hasPeriods = plays.some(p => p.period)

  return (
    <ol className="pbp" aria-live={live ? "polite" : undefined}>
      {ordered.map((p, i) => {
        const team = p.side === "local" ? localTeam : visitTeam
        const showPeriod = hasPeriods && (i === 0 || ordered[i - 1].period !== p.period)
        return (
          <li key={p.id} className={`pbp-row is-${p.side}${i === 0 && live ? " is-new" : ""}`} style={teamStyle(team, p.side === "local" ? "#0E0E10" : "#55555F")}>
            {showPeriod && <span className="pbp-period">{p.period === 2 ? "2º tiempo" : p.period === 1 ? "1er tiempo" : "Sin tiempo"}</span>}
            <span className="pbp-time">{timeOf(p.created_at)}</span>
            <span className="pbp-badge" aria-hidden="true">+{p.points}</span>
            <span className="pbp-text">
              <b>{team.name}</b>
              <span>{PLAY_LABELS[p.kind]}</span>
            </span>
            <span className="pbp-score" aria-label={`Marcador ${p.local_after} a ${p.visit_after}`}>
              <span className={p.side === "local" ? "is-hit" : ""}>{p.local_after}</span>
              <i>–</i>
              <span className={p.side === "visit" ? "is-hit" : ""}>{p.visit_after}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
