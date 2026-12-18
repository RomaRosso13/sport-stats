import { useEffect, useState } from "react"
import type { CSSProperties } from "react"
import { Link, useParams } from "react-router-dom"
import TeamLogo from "../common/TeamLogo"
import VenueLink from "../common/VenueLink"
import { useFavoriteTeam } from "../../hooks/useFavoriteTeam"
import { isMatchLive } from "../../utils/liveMatch"
import "./FieldBoard.css"

/**
 * Rediseño 2027 · Vista "Horario" del calendario (opción B · vista aérea).
 * Cada cancha es una columna dibujada como campo visto desde arriba: zona
 * de anotación con el nombre arriba, pasto a rayas con una línea por hora
 * y los partidos como tarjetas en su horario. En el teléfono se ve una
 * cancha a la vez con pestañas para cambiar.
 */

type Team = { id: string | number; name: string; logo_url?: string | null }
type Game = {
  id: string | number
  hour: string | null
  status?: string | null
  local_points?: number | null
  visit_points?: number | null
  local_team: Team
  visit_team: Team
  field_id?: string | number | null
  field?: { id?: string | number; name?: string | null } | null
  branch?: { name?: string | null; maps_url?: string | null } | null
  category?: { type?: string | null; name?: string | null } | null
  live_since?: string | null
}

type Props = {
  date: string | null
  games: Game[]
  startHour: number
  endHour: number
  duration: number
}

const CATEGORY_LABELS: Record<string, string> = { Mixto: "Mixto", Femenil: "Femenil", Varonil: "Varonil" }

const toMinutes = (h: string | null | undefined) => {
  if (!h) return null
  const [hh, mm] = h.split(":").map(Number)
  return Number.isFinite(hh) ? hh * 60 + (mm || 0) : null
}

const fmt = (m: number) => `${Math.floor(m / 60) % 24 === 0 && m > 0 ? 24 : Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Minuto actual del día; se refresca cada 30 s solo si la jornada es hoy. */
function useNowMinutes(active: boolean) {
  const read = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
  const [now, setNow] = useState(read)
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(read()), 30_000)
    return () => clearInterval(t)
  }, [active])
  return now
}

type Placed = Game & { start: number; lane: number; lanes: number }

/** Si dos partidos de la misma cancha se enciman, van lado a lado. */
function placeGames(games: Game[], duration: number): Placed[] {
  const sorted = games
    .map(g => ({ ...g, start: toMinutes(g.hour) }))
    .filter((g): g is Game & { start: number } => g.start != null)
    .sort((a, b) => a.start - b.start)

  const laneEnds: number[] = []
  const placed = sorted.map(g => {
    let lane = laneEnds.findIndex(end => end <= g.start)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(0) }
    laneEnds[lane] = g.start + duration
    return { ...g, lane, lanes: 1 }
  })
  const lanes = Math.max(1, laneEnds.length)
  return placed.map(g => ({ ...g, lanes }))
}

function FieldCard({ game, from, duration, live, slug, isFavorite }: {
  game: Placed
  from: number
  duration: number
  live: boolean
  slug: string
  isFavorite: (id: string | number) => boolean
}) {
  const finished = game.status === "Terminado" && game.local_points != null && game.visit_points != null
  // Mejoras · A2: con marcador en vivo real se muestra el marcador al momento.
  const realLive = !finished && isMatchLive(game) && game.local_points != null && game.visit_points != null
  const showScore = finished || realLive
  const localWon = finished && game.local_points > game.visit_points
  const visitWon = finished && game.visit_points > game.local_points
  const catType = game.category?.type || game.category?.name || ""
  const catClass = catType ? `cat-${catType.toLowerCase()}` : ""
  const postponed = game.status === "Pospuesto"
  const status = finished ? "Final" : postponed ? "Pospuesto" : realLive ? "En vivo" : live ? "En juego" : (game.hour || "").slice(0, 5)

  const style = {
    "--m": game.start - from,
    "--dur": duration,
    "--lane": game.lane,
    "--lanes": game.lanes
  } as CSSProperties

  const team = (t: Team, points: number | null | undefined, won: boolean, lost: boolean) => (
    <span className={`fb-team${won ? " is-win" : ""}${lost ? " is-loss" : ""}${isFavorite(t.id) ? " is-fav" : ""}`}>
      <TeamLogo logoUrl={t.logo_url} name={t.name} alt="" className="fb-logo" />
      <span className="fb-name" title={t.name}>{t.name}</span>
      {isFavorite(t.id) && <span className="fb-fav" title="Mi equipo">★</span>}
      {showScore && <span className={`fb-score fs-num${won ? " is-win" : ""}`}>{points}</span>}
    </span>
  )

  const label = finished
    ? `${game.local_team.name} ${game.local_points}, ${game.visit_team.name} ${game.visit_points}. Final.`
    : `${game.local_team.name} contra ${game.visit_team.name}, ${live ? "en juego" : `${(game.hour || "").slice(0, 5)}`}`

  return (
    <Link
      to={`/${slug}/partido/${game.id}`}
      className={`fb-card ${catClass}${live ? " is-live" : ""}${finished ? " is-final" : ""}`}
      style={style}
      aria-label={label}
    >
      <span className="fb-meta">
        <span className={`fb-cat ${catClass}`}>{CATEGORY_LABELS[catType] || catType}</span>
        <span className="fb-status">{live && <span className="fb-live-dot" aria-hidden="true" />}{status}</span>
      </span>
      {team(game.local_team, game.local_points, localWon, visitWon)}
      {team(game.visit_team, game.visit_points, visitWon, localWon)}
    </Link>
  )
}

export default function FieldBoard({ date, games, startHour, endHour, duration }: Props) {
  const { leagueSlug = "" } = useParams()
  const { isFavorite } = useFavoriteTeam()
  const [selected, setSelected] = useState(0)

  const isToday = date === todayKey()
  const now = useNowMinutes(isToday)

  // Canchas, en el orden en que aparecen sus partidos.
  const fieldMap = new Map<string, { key: string; name: string; branch: Game["branch"]; games: Game[] }>()
  for (const g of games) {
    const key = String(g.field_id ?? g.field?.id ?? "sin-cancha")
    if (!fieldMap.has(key)) fieldMap.set(key, { key, name: g.field?.name || "Cancha por asignar", branch: g.branch, games: [] })
    fieldMap.get(key)!.games.push(g)
  }
  const fields = [...fieldMap.values()]
    .map(f => ({ ...f, placed: placeGames(f.games, duration) }))
    .sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }))

  // Rango de horas: el configurado, ampliado si algún partido queda fuera.
  const starts = fields.flatMap(f => f.placed.map(g => g.start))
  const from = Math.min(startHour * 60, starts.length ? Math.floor(Math.min(...starts) / 60) * 60 : Infinity)
  const to = Math.max(endHour * 60, starts.length ? Math.ceil((Math.max(...starts) + duration) / 60) * 60 : 0)
  const span = Math.max(60, to - from)

  const hours: number[] = []
  for (let m = from; m <= from + span; m += 30) hours.push(m)

  const showNow = isToday && now >= from && now <= from + span
  const sel = Math.min(selected, Math.max(fields.length - 1, 0))

  if (!fields.length) return <p className="calendar-day-empty">Sin partidos en esta categoría.</p>

  return (
    <div className="fb" style={{ "--span": span, "--cols": fields.length, "--dur-all": duration } as CSSProperties}>
      {fields.length > 1 && (
        <div className="fb-tabs" role="tablist" aria-label="Canchas">
          {fields.map((f, i) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={i === sel}
              className={`fb-tab${i === sel ? " is-active" : ""}`}
              onClick={() => setSelected(i)}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}

      <div className="fb-scroll">
        <div className="fb-grid">
          <div className="fb-hours" aria-hidden="true">
            {hours.map(m => (
              <span key={m} className={`fb-hour${m % 60 === 0 ? " is-major" : ""}`} style={{ "--m": m - from } as CSSProperties}>
                {m % 60 === 0 ? fmt(m) : ":30"}
              </span>
            ))}
          </div>

          {fields.map((f, i) => (
            <section key={f.key} className={`fb-col${i === sel ? " is-selected" : ""}`} aria-label={f.name}>
              <header className="fb-zone fb-zone--top">
                <span className="fb-field-name">{f.name}</span>
                <span className="fb-field-count">{f.games.length} {f.games.length === 1 ? "partido" : "partidos"}</span>
              </header>
              <div className="fb-turf">
                {f.placed.map(g => (
                  <FieldCard
                    key={g.id}
                    game={g}
                    from={from}
                    duration={duration}
                    live={g.status !== "Pospuesto" && (isMatchLive(g) || (isToday && g.status !== "Terminado" && now >= g.start && now < g.start + duration))}
                    slug={leagueSlug}
                    isFavorite={id => isFavorite(id)}
                  />
                ))}
              </div>
              <footer className="fb-zone fb-zone--bottom">
                {f.branch ? <VenueLink branch={f.branch} /> : <span>&nbsp;</span>}
              </footer>
            </section>
          ))}

          {showNow && (
            <div className="fb-now" style={{ "--m": now - from } as CSSProperties} aria-label={`Hora actual ${fmt(now)}`}>
              <span className="fb-now-pill">{fmt(now)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
