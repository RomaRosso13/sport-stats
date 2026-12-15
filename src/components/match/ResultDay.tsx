import { useState } from "react"
import JornadaExportPanel from "./JornadaExportPanel"
import TeamLogo from "../common/TeamLogo"
import { DateRail } from "./DateRail"
import { ScoreLine } from "./ScoreLine"
import { SectionHeader } from "../ui"
import { getWinProbabilities } from "../../utils/getWinProbability"
import "./ResultDay.css"

function ResultsDay({ matchday, teams, mvpByMatch = {}, standingsById = {}, league, category, season, canExport = false }) {
  const [showExportPanel, setShowExportPanel] = useState(false)
  const byeTeams = getByeTeams(teams, matchday.games)

  function getByeTeams(teams, games) {
    if (!teams || teams.length === 0) return []

    const teamsThatPlayed = new Set()

    games.forEach(game => {
      teamsThatPlayed.add(game.local_team.id)
      teamsThatPlayed.add(game.visit_team.id)
    })

    return teams.filter(team => !teamsThatPlayed.has(team.id))
  }


  const totalGames = matchday.games.length
  const finishedGames = matchday.games.filter(g => g.status === "Terminado").length
  const reviewGames = matchday.games.filter(g => g.status === "Por aprobar").length
  const pendingGames = totalGames - finishedGames - reviewGames

  const summaryParts = [
    `${totalGames} ${totalGames === 1 ? "partido" : "partidos"}`,
    reviewGames > 0 ? `${reviewGames} por aprobar` : null,
    pendingGames > 0 ? `${pendingGames} por jugar` : null
  ].filter(Boolean).join(" · ")

  // Rediseño 2027: encabezado editorial, crónica como bloque destacado,
  // riel de fecha y cada partido como marcador en línea (antes: tarjetas).
  return (
    <section className="results-day">
      <SectionHeader
        title={matchday.name}
        action={canExport && (
          <button type="button" className="fs-underline export-jornada-btn" onClick={() => setShowExportPanel(true)}>
            Descargar imagen de la jornada
          </button>
        )}
      />

      {matchday.summary && (
        <article className="chronicle">
          <div className="chronicle-tags">
            <span className="chronicle-tag">Crónica</span>
            <span className="chronicle-tag is-outline">Generado con IA</span>
          </div>
          <p className="chronicle-text">{matchday.summary}</p>
        </article>
      )}

      <DateRail date={matchday.date} caption={summaryParts}>
        {matchday.games.map((match, i) => {
          const isPending = match.status !== "Terminado" && match.status !== "Por aprobar"
          return (
            <ScoreLine
              key={match.id}
              match={match}
              index={i}
              mvpName={mvpByMatch[match.id]?.name}
              winProb={isPending ? getWinProbabilities(standingsById[match.local_team.id], standingsById[match.visit_team.id]) : null}
            />
          )
        })}

        {byeTeams.length > 0 && (
          <div className="bye-section">
            <span className="bye-label">Descansan</span>
            <span className="bye-teams">
              {byeTeams.map(team => (
                <span key={team.id} className="bye-team">
                  <TeamLogo logoUrl={team.logo_url} name={team.name} alt="" className="bye-team-logo" />
                  {team.name}
                </span>
              ))}
            </span>
          </div>
        )}
      </DateRail>

      {showExportPanel && (
        <JornadaExportPanel
          onClose={() => setShowExportPanel(false)}
          league={league}
          category={category}
          season={season}
          matchday={matchday}
          mvpByMatch={mvpByMatch}
        />
      )}
    </section>
  )
}


export default ResultsDay
