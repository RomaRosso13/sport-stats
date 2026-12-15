import type { ReactNode } from "react"
import { parseLocalDate } from "../../utils/parseLocalDate"
import "./DateRail.css"

/**
 * Rediseño 2027 · Riel de fecha.
 * Columna con la fecha en tipografía grande (SÁB / 14 / DIC) que se queda
 * fija al hacer scroll mientras pasan los partidos de ese día.
 *
 *   <DateRail date="2026-12-14" caption="Jornada 9">
 *     {games.map((m, i) => <ScoreLine key={m.id} match={m} index={i} />)}
 *   </DateRail>
 */

type DateRailProps = {
  /** "YYYY-MM-DD" (como viene de Supabase) o Date. */
  date: string | Date | null | undefined
  /** Texto pequeño debajo de la fecha ("Jornada 9", "3 partidos"). */
  caption?: ReactNode
  /** Contenido a la derecha del riel (normalmente ScoreLines). */
  children?: ReactNode
  /** Versión chica para columnas angostas. */
  compact?: boolean
  className?: string
}

const weekday = new Intl.DateTimeFormat("es-MX", { weekday: "short" })
const month = new Intl.DateTimeFormat("es-MX", { month: "short" })
const full = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" })

const clean = (s: string) => s.replace(".", "").toUpperCase()

export function DateRail({ date, caption, children, compact, className = "" }: DateRailProps) {
  const d = parseLocalDate(date)

  return (
    <div className={`fs-railed ${compact ? "fs-railed--compact" : ""} ${className}`.trim()}>
      <div className="fs-rail">
        {d ? (
          <time dateTime={`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`} aria-label={full.format(d)}>
            <span className="fs-rail-wd" aria-hidden="true">{clean(weekday.format(d))}</span>
            <span className="fs-rail-day" aria-hidden="true">{d.getDate()}</span>
            <span className="fs-rail-mon" aria-hidden="true">{clean(month.format(d))}</span>
          </time>
        ) : (
          <span className="fs-rail-day fs-rail-tbd">Por definir</span>
        )}
        {caption && <span className="fs-rail-cap">{caption}</span>}
      </div>
      <div className="fs-railed-body">{children}</div>
    </div>
  )
}

export default DateRail
