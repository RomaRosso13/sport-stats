import { useMemo } from 'react'
import { DateRail } from '../match/DateRail'
import { ScoreLine } from '../match/ScoreLine'
import type { ScoreLineMatch } from '../match/ScoreLine'
import { groupGamesByDate } from '../../utils/groupGamesByDate'
import { getWinProbabilities } from '../../utils/getWinProbability'
import './RecentResults.css'

// Rediseño 2027: próximos partidos con riel de fecha + marcador en línea.
// La probabilidad de victoria se dibuja como la línea dividida de abajo.
type Game = ScoreLineMatch & { matchday?: string | null }
type Props = { data: { games: Game[] } | null; standings?: { id: string | number }[] }

function NextGameDay({ data, standings = [] }: Props) {
  const standingsById = useMemo(
    () => Object.fromEntries(standings.map(row => [row.id, row])),
    [standings]
  )

  if (!data) {
    return <p className="fs-empty-line">Temporada finalizada</p>
  }

  let i = 0
  return (
    <div className="fs-recent">
      {groupGamesByDate(data.games).map(group => (
        <DateRail key={group.date ?? 'sin-fecha'} date={group.date} caption={group.matchday} compact>
          {group.games.map(p => (
            <ScoreLine
              key={p.id}
              match={p}
              size="sm"
              index={i++}
              winProb={getWinProbabilities(standingsById[p.local_team.id], standingsById[p.visit_team.id])}
            />
          ))}
        </DateRail>
      ))}
    </div>
  )
}

export default NextGameDay
