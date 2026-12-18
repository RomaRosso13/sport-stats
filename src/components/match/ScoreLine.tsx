import type { CSSProperties, ReactNode } from "react"
import { Link, useParams } from "react-router-dom"
import TeamLogo from "../common/TeamLogo"
import { STAGE_LABELS } from "../../utils/matchStages"
import { isValidHex } from "../../utils/colorMath"
import { useFavoriteTeam } from "../../hooks/useFavoriteTeam"
import { isMatchLive } from "../../utils/liveMatch"
import { incidentText, matchIncident } from "../../utils/reschedule"
import type { ReschedMatch } from "../../utils/reschedule"
import "./ScoreLine.css"

/**
 * Rediseño 2027 · "Marcador en línea".
 * Reemplaza MatchCard, ResultCard, TeamScheduleRow y el estilo de
 * BracketMatchCard. Recibe el mismo objeto `match` de Supabase que ellos.
 *
 *   <ScoreLine match={m} />                          // resultado / calendario
 *   <ScoreLine match={m} size="sm" resultFor={id} /> // calendario de un equipo
 *   <ScoreLine match={m} layout="stacked" />         // cuadro de playoffs
 */

type Team = { id: string | number; name: string; logo_url?: string | null; primary_color?: string | null }

export type ScoreLineMatch = {
  id: string | number
  status?: string | null
  type?: string | null
  local_team: Team
  visit_team: Team
  local_points?: number | null
  visit_points?: number | null
  hour?: string | null
  date?: string | null
  field?: { name?: string | null } | null
  branch?: { name?: string | null; maps_url?: string | null } | null
  live_since?: string | null
  /** Mejoras · B3 */
  postponed_reason?: string | null
  original_date?: string | null
  original_hour?: string | null
  forfeit?: "local" | "visit" | "both" | null
}

type ScoreLineProps = {
  match: ScoreLineMatch
  /** Forzar "en vivo". Por defecto se calcula con live_since (Mejoras · A2). */
  live?: boolean
  size?: "md" | "sm"
  /** "row" = una línea (se apila sola en pantallas angostas); "stacked" = siempre dos renglones. */
  layout?: "row" | "stacked"
  /** Muestra G / P / E desde la perspectiva de este equipo (calendario de equipo). */
  resultFor?: string | number
  /** Probabilidad para partidos sin jugar: se dibuja como línea dividida abajo. */
  winProb?: { local: number; visit: number } | null
  /** Nombre del jugador destacado, se agrega a la línea de abajo. */
  mvpName?: string | null
  /** Reemplaza la línea de abajo completa. */
  meta?: ReactNode
  /** Destino del enlace. Default: página del partido. `null` = no es enlace. */
  to?: string | null
  showLogos?: boolean
  /** Posición en la lista, para escalonar la animación de entrada. */
  index?: number
  /** Marca al equipo campeón en playoffs. */
  championId?: string | number | null
  className?: string
}

const FINISHED = "Terminado"
const REVIEW = "Por aprobar"

function teamColor(t: Team, fallback = "var(--accent)") {
  return isValidHex(t.primary_color ?? undefined) ? (t.primary_color as string) : fallback
}

export function ScoreLine({
  match,
  live: liveProp,
  size = "md",
  layout = "row",
  resultFor,
  winProb,
  mvpName,
  meta,
  to,
  showLogos = true,
  index = 0,
  championId,
  className = "",
}: ScoreLineProps) {
  const { leagueSlug } = useParams()
  const { isFavorite } = useFavoriteTeam()
  const { local_team: a, visit_team: b } = match
  const incident = matchIncident(match as ReschedMatch)
  const live = incident === "pospuesto" ? false : liveProp ?? isMatchLive(match)
  const finished = match.status === FINISHED
  const review = match.status === REVIEW
  const hasScore = (finished || review || live) && match.local_points != null && match.visit_points != null
  const sa = match.local_points ?? 0
  const sb = match.visit_points ?? 0
  const aWon = finished && sa > sb
  const bWon = finished && sb > sa
  const draw = finished && sa === sb
  // Forfeit sin nadie presente: derrota para ambos.
  const bothLost = finished && match.forfeit === "both"

  // Estado (primera columna)
  let status: ReactNode
  let statusClass = ""
  if (live) {
    status = <><span className="fs-live fs-sl-dot" aria-hidden="true" />En vivo</>
    statusClass = "is-live"
  } else if (incident === "pospuesto") {
    status = "Pospuesto"
    statusClass = "is-postponed"
  } else if (incident === "forfeit") {
    status = "Forfeit"
    statusClass = "is-forfeit"
  } else if (finished) {
    status = "Final"
  } else if (review) {
    status = "Por aprobar"
    statusClass = "is-review"
  } else {
    status = match.hour ? match.hour.slice(0, 5) : "Por definir"
    statusClass = "is-pending"
  }

  // Perspectiva de un equipo (G/P/E)
  let result: "G" | "P" | "E" | null = null
  if (resultFor != null && finished) {
    const mine = String(a.id) === String(resultFor) ? sa : sb
    const theirs = String(a.id) === String(resultFor) ? sb : sa
    result = mine > theirs ? "G" : mine < theirs ? "P" : "E"
  }

  // Línea de abajo
  const stage = match.type && match.type !== "Regular" ? STAGE_LABELS[match.type as keyof typeof STAGE_LABELS] : null
  const metaParts = [stage, match.branch?.name, match.field?.name, mvpName ? `MVP ${mvpName}` : null].filter(Boolean)
  const incidentLine = incident ? incidentText(match as ReschedMatch) : ""
  const baseMeta = meta ?? (metaParts.length ? metaParts.join(" · ") : null)
  const metaContent = incidentLine
    ? <><b className={`fs-sl-incident is-${incident}`}>{incidentLine}</b>{baseMeta ? <> · {baseMeta}</> : null}</>
    : baseMeta

  // Línea de color: ganador al 100%, en vivo al 64%, pendiente con probabilidad dividida
  const winnerColor = aWon ? teamColor(a) : bWon ? teamColor(b) : "var(--ink)"
  let underline: ReactNode = null
  if (finished && !draw && !bothLost) underline = <span className="fs-sl-ul fs-growx" style={{ background: winnerColor, ["--delay" as string]: `${200 + index * 80}ms` }} />
  else if (live) underline = <span className="fs-sl-ul fs-growx is-live" />
  else if (!finished && !review && winProb) {
    underline = (
      <span className="fs-sl-prob" title={`Probabilidad según historial: ${a.name} ${winProb.local}% · ${b.name} ${winProb.visit}%`}>
        <span style={{ width: `${winProb.local}%`, background: teamColor(a, "var(--ink)") }} />
        <span style={{ width: `${winProb.visit}%`, background: teamColor(b, "var(--faint)") }} />
      </span>
    )
  }

  const nameCls = (won: boolean, lost: boolean, id: Team["id"]) =>
    [
      "fs-sl-name",
      won && "is-win",
      lost && "is-loss",
      resultFor != null && String(id) === String(resultFor) && "is-focus",
      isFavorite(id) && "is-fav",
    ].filter(Boolean).join(" ")

  const champ = (t: Team) => championId != null && String(t.id) === String(championId)

  const body = (
    <div className="fs-sl-grid">
      <span className={`fs-sl-status ${statusClass}`}>
        {result ? <span className={`fs-sl-result is-${result}`}>{result}</span> : status}
      </span>

      <span className={`${nameCls(aWon, bWon || bothLost, a.id)} fs-sl-a`}>
        {isFavorite(a.id) && <span className="fs-sl-fav" title="Mi equipo">★</span>}
        <span className="fs-sl-label" title={a.name}>{a.name}</span>
        {champ(a) && <span className="fs-sl-champ" title="Campeón">🏆</span>}
        {showLogos && <TeamLogo logoUrl={a.logo_url} name={a.name} alt="" className="fs-sl-logo" />}
      </span>

      <span className={`fs-sl-score fs-sl-sa ${aWon ? "is-win" : bWon ? "is-loss" : ""}`}>{hasScore ? sa : "·"}</span>
      <span className="fs-sl-dash" aria-hidden="true">–</span>
      <span className={`fs-sl-score fs-sl-sb ${bWon ? "is-win" : aWon ? "is-loss" : ""}`}>{hasScore ? sb : "·"}</span>

      <span className={`${nameCls(bWon, aWon || bothLost, b.id)} fs-sl-b`}>
        {showLogos && <TeamLogo logoUrl={b.logo_url} name={b.name} alt="" className="fs-sl-logo" />}
        <span className="fs-sl-label" title={b.name}>{b.name}</span>
        {isFavorite(b.id) && <span className="fs-sl-fav" title="Mi equipo">★</span>}
        {champ(b) && <span className="fs-sl-champ" title="Campeón">🏆</span>}
      </span>

      {to !== null && (
        <svg className="fs-sl-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      )}

      {metaContent && <span className="fs-sl-meta">{metaContent}</span>}
    </div>
  )

  const label = (hasScore
    ? `${a.name} ${sa}, ${b.name} ${sb}${live ? ", en vivo" : finished ? ", final" : review ? ", por aprobar" : ""}`
    : `${a.name} contra ${b.name}${match.hour ? `, ${match.hour.slice(0, 5)}` : ""}`)
    + (incidentLine ? `. ${incidentLine}` : "")
    + (metaParts.length && !meta ? `. ${metaParts.join(", ")}` : "")

  const cls = [
    "fs-sl",
    (isFavorite(a.id) || isFavorite(b.id)) && "is-fav",
    size === "sm" && "fs-sl--sm",
    layout === "stacked" && "fs-sl--stacked",
    to === null && "fs-sl--static",
    "fs-rise",
    className,
  ].filter(Boolean).join(" ")
  const style = { "--i": index } as CSSProperties

  if (to === null) {
    return (
      <div className={cls} style={style}>
        {body}
        {underline}
      </div>
    )
  }

  return (
    <Link to={to ?? `/${leagueSlug}/partido/${match.id}`} className={cls} style={style} aria-label={label}>
      {body}
      {underline}
    </Link>
  )
}

export default ScoreLine
