import { useState } from "react"
import { getStatKeys, getStatLabels } from "../../constants/statFields"
import { buildJornadaZip } from "../../utils/jornadaZip"
import { slugifyFileName } from "../../utils/zip"
import JornadaExportPanel from "./JornadaExportPanel"
import TeamLogo from "../common/TeamLogo"
import { DateRail } from "./DateRail"
import { ScoreLine } from "./ScoreLine"
import { SectionHeader } from "../ui"
import { getWinProbabilities } from "../../utils/getWinProbability"
import "./ResultDay.css"

function ResultsDay({ matchday, teams, mvpByMatch = {}, standingsById = {}, statsByMatch = {}, allMatchdays = [], league, category, season, canExport = false }) {
  const [showExportPanel, setShowExportPanel] = useState(false)
  const statLabels = getStatLabels(league)
  // Mejoras · D2 — toda la jornada en un .zip
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number } | null>(null)
  const [zipError, setZipError] = useState("")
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


  async function downloadZip() {
    try {
      setZipError("")
      setZipProgress({ done: 0, total: 1 })
      const blob = await buildJornadaZip({
        league, category, season, matchday, allMatchdays, teams,
        mvpByMatch, statsByMatch, standingsById, byeTeams,
        statSections: getStatKeys(league).map(key => ({ key, label: statLabels[key] })),
        onProgress: (done, total) => setZipProgress({ done, total })
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${slugifyFileName(`${matchday.name} ${category?.type || ""} ${league?.slug || ""}`)}.zip`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      console.error(err)
      setZipError(err?.message || "No se pudo generar el .zip")
    } finally {
      setZipProgress(null)
    }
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

  // Rediseño 2027: encabezado editorial, riel de fecha y cada partido como marcador en línea (antes: tarjetas).
  // La crónica (IA) va al final, plegada, para no robar protagonismo.
  return (
    <section className="results-day">
      <SectionHeader
        title={matchday.name}
        action={canExport && (
          <span className="export-jornada-actions">
            <button type="button" className="fs-underline export-jornada-btn" onClick={() => setShowExportPanel(true)}>
              Descargar imagen
            </button>
            <button type="button" className="fs-underline export-jornada-btn" onClick={downloadZip} disabled={!!zipProgress} aria-live="polite">
              {zipProgress ? `Generando ${zipProgress.done} de ${zipProgress.total}…` : "Todo en .zip"}
            </button>
          </span>
        )}
      />

      {zipError && <p className="export-jornada-error" role="alert">{zipError}</p>}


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

        {matchday.summary && (
          <details className="chronicle">
            <summary>
              <span className="chronicle-label">Crónica de la jornada</span>
              <span className="chronicle-ai">Generado con IA</span>
            </summary>
            <p className="chronicle-text">{matchday.summary}</p>
          </details>
        )}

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
          standingsById={standingsById}
          byeTeams={byeTeams}
        />
      )}
    </section>
  )
}


export default ResultsDay
