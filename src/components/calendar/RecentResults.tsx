import { DateRail } from "../match/DateRail"
import { ScoreLine } from "../match/ScoreLine"
import type { ScoreLineMatch } from "../match/ScoreLine"
import { groupGamesByDate } from "../../utils/groupGamesByDate"
import "./RecentResults.css"

// Rediseño 2027: los resultados recientes se agrupan por fecha con el riel
// de fecha y cada partido es un marcador en línea (antes: tarjetas).
type Game = ScoreLineMatch & { matchday?: string | null }

function RecentResults({ games }: { games: Game[] }) {
  if (games.length === 0) {
    return <p className="fs-empty-line">Aún no hay partidos jugados</p>
  }

  let i = 0
  return (
    <div className="fs-recent">
      {groupGamesByDate(games).map(group => (
        <DateRail key={group.date ?? 'sin-fecha'} date={group.date} caption={group.matchday} compact>
          {group.games.map(m => (
            <ScoreLine key={m.id} match={m} size="sm" index={i++} />
          ))}
        </DateRail>
      ))}
    </div>
  )
}

export default RecentResults
