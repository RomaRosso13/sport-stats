import VenueLink from "../common/VenueLink"
import { DateRail } from "../match/DateRail"
import { ScoreLine } from "../match/ScoreLine"
import FieldBoard from "./FieldBoard"
import "./CalendarDay.css"

const CATEGORY_LABELS = {
  Mixto: "Mixto",
  Femenil: "Femenil",
  Varonil: "Varonil"
}

// Rediseño 2027: la jornada es un riel de fecha + los partidos.
// - view="list": agrupados por campo como marcadores en línea.
// - view="grid": vista Horario, canchas vistas desde arriba (FieldBoard).
function CalendarDay({ matchday, calendarConfig, view = "list" }) {
  const START_HOUR = calendarConfig?.startHour ?? 20
  const END_HOUR = calendarConfig?.endHour ?? 24
  const MATCH_DURATION = calendarConfig?.matchDuration ?? 40

  function formatMatchdayDate(dateStr) {
    if (!dateStr) return ""
    const date = new Date(`${dateStr}T00:00:00`)
    const formatted = date.toLocaleDateString("es-MX", {
      weekday: "long",
      day: "numeric",
      month: "long"
    })
    return formatted.charAt(0).toUpperCase() + formatted.slice(1)
  }

  function groupGamesByField(games) {
    const map: Record<string, { id: string; name: string; branch: typeof games[number]["branch"]; games: typeof games }> = {}
    games.forEach(game => {
      const fieldId = game.field_id ?? "sin-cancha"
      if (!map[fieldId]) {
        map[fieldId] = {
          id: fieldId,
          name: game.field?.name || "Cancha por asignar",
          branch: game.branch,
          games: []
        }
      }
      map[fieldId].games.push(game)
    })
    return Object.values(map)
  }

  const fields = groupGamesByField(matchday.games)
  const totalMatches = matchday.games.length
  const finishedMatches = matchday.games.filter(g => g.status === "Terminado").length
  const pending = totalMatches - finishedMatches

  const caption = (
    <>
      {matchday.name}
      <br />
      {totalMatches} {totalMatches === 1 ? "partido" : "partidos"}
      {pending > 0 && pending < totalMatches ? ` · ${pending} por jugar` : ""}
    </>
  )

  const label = `${matchday.name}, ${formatMatchdayDate(matchday.date)}`

  if (view === "grid") {
    return (
      <section className="calendar-day-list calendar-day-board" id={`jornada-${matchday.id}`} aria-label={label}>
        <DateRail date={matchday.date} caption={caption}>
          <FieldBoard
            date={matchday.date}
            games={matchday.games}
            startHour={START_HOUR}
            endHour={END_HOUR}
            duration={MATCH_DURATION}
          />
        </DateRail>
      </section>
    )
  }

  let index = 0
  return (
    <section className="calendar-day-list" id={`jornada-${matchday.id}`} aria-label={label}>
      <DateRail date={matchday.date} caption={caption}>
        {fields.length === 0 && <p className="calendar-day-empty">Sin partidos en esta categoría.</p>}
        {fields.map(field => (
          <div key={field.id} className="calendar-field">
            <div className="calendar-field-head">
              <span className="calendar-field-name">{field.name}</span>
              <span className="calendar-field-branch"><VenueLink branch={field.branch} /></span>
              <span className="calendar-field-count">{field.games.length} {field.games.length === 1 ? "partido" : "partidos"}</span>
            </div>
            {[...field.games]
              .sort((x, y) => (x.hour || "").localeCompare(y.hour || ""))
              .map(match => (
                <ScoreLine
                  key={match.id}
                  match={match}
                  index={index++}
                  meta={CATEGORY_LABELS[match.category?.type] || match.category?.type || match.category?.name}
                />
              ))}
          </div>
        ))}
      </DateRail>
    </section>
  )
}

export default CalendarDay
