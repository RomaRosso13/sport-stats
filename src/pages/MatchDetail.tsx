import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'

import type { CSSProperties } from 'react'
import Loader from '../components/common/Loader'
import TeamLogo from '../components/common/TeamLogo'
import VenueLink from '../components/common/VenueLink'
import HeadToHead from '../components/match/HeadToHead'
import MatchExportPanel from '../components/match/MatchExportPanel'
import MatchDiscipline from '../components/match/MatchDiscipline'
import { incidentText, matchIncident } from '../utils/reschedule'
import AddToCalendar from '../components/common/AddToCalendar'

import { useLeague } from '../context/LeagueContext'
import { useAuth } from '../context/AuthContext'
import { useCategory } from '../context/CategoryContext'
import { useSeason } from '../context/SeasonContext'

import { getMatchById, getHeadToHeadMatches } from '../services/match.service'
import { getPlaysByMatch, subscribeMatch } from '../services/live.service'
import { isMatchLive } from '../utils/liveMatch'
import { LIVE_HEARTBEAT_MS, trackLive } from '../libs/tracker'
import type { MatchPlay } from '../utils/liveMatch'
import PlayByPlay from '../components/match/PlayByPlay'
import { getIndividualStatsByMatchId } from '../services/individual_stats.service'
import { STAGE_LABELS } from '../utils/matchStages'
import { getContrastText, isValidHex } from '../utils/colorMath'
import { useCountUp } from '../hooks/useCountUp'
import { Button, SectionHeader } from '../components/ui'
import { calculateMatchMVP } from '../utils/calculateMatchMVP'
import { parseLocalDate } from '../utils/parseLocalDate'
import { getStatKeys, getStatLabels } from '../constants/statFields'

import './MatchDetail.css'

function getInitial(name) {
  return name?.trim().charAt(0).toUpperCase() || '?'
}

function buildTeamBoxScore(stats, teamId, statSections) {
  const rows = stats.filter(row => String(row.team_id) === String(teamId))

  return statSections
    .map(({ key, label }) => ({
      key,
      label,
      players: rows
        .filter(row => (row[key] || 0) > 0)
        .map(row => ({
          id: row.player.id,
          name: row.player.name,
          number: row.player.number,
          photo: row.player.image_url,
          value: row[key]
        }))
        .sort((a, b) => b.value - a.value)
    }))
    .filter(section => section.players.length > 0)
}

function MatchDetail() {
  const { league } = useLeague()
  const { matchId } = useParams()
  const statLabels = getStatLabels(league)
  const statKeys = getStatKeys(league)
  const STAT_SECTIONS = statKeys.map(key => ({ key, label: statLabels[key] }))

  const [match, setMatch] = useState(null)
  const [stats, setStats] = useState([])
  const [headToHead, setHeadToHead] = useState([])
  const [loading, setLoading] = useState(true)
  const [showExport, setShowExport] = useState(false)
  const { user } = useAuth()
  const { category } = useCategory()
  const { season } = useSeason()

  useEffect(() => {
    if (!matchId) return

    async function loadMatch() {
      try {
        setLoading(true)

        const matchData = await getMatchById(matchId)
        setMatch(matchData)

        const [statsData, h2hData] = await Promise.all([
          getIndividualStatsByMatchId(matchId),
          getHeadToHeadMatches(matchData.local_team.id, matchData.visit_team.id, matchId)
        ])
        setStats(statsData || [])
        setHeadToHead(h2hData || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    loadMatch()
  }, [matchId])

  // Mejoras · A2 + B5: marcador en tiempo real y jugada por jugada.
  const [plays, setPlays] = useState<MatchPlay[]>([])
  useEffect(() => {
    if (!matchId) return
    let alive = true
    const loadPlays = () => getPlaysByMatch(matchId)
      .then(rows => { if (alive) setPlays((rows || []) as MatchPlay[]) })
      .catch(err => console.error(err))
    loadPlays()
    const unsubscribe = subscribeMatch(matchId, row => {
      setMatch(prev => (prev ? { ...prev, status: row.status, local_points: row.local_points, visit_points: row.visit_points, live_since: row.live_since } : prev))
      loadPlays()
    })
    return () => { alive = false; unsubscribe() }
  }, [matchId])

  const isFinished = match?.status === 'Terminado'
  // Mejoras · B3
  const incident = match ? matchIncident(match) : null
  const isPostponed = incident === 'pospuesto'
  const isReview = match?.status === 'Por aprobar'
  const isLive = !!match && !isFinished && !isPostponed && isMatchLive(match)
  const statusClass = isFinished ? 'finished' : isReview ? 'review' : isLive ? 'live' : isPostponed ? 'postponed' : 'pending'
  const localGano = !!match && isFinished && match.local_points > match.visit_points
  const visitanteGano = !!match && isFinished && match.visit_points > match.local_points
  const hasScore = !!match && (isFinished || isReview || isLive) && match.local_points != null

  // Mejoras · E3: "sigo viendo en vivo" cada 5 min mientras la pestaña está visible.
  const liveMatchId = isLive ? Number(match.id) : null
  useEffect(() => {
    if (!liveMatchId) return
    const beat = () => { if (document.visibilityState === 'visible') trackLive(liveMatchId) }
    beat()
    const id = setInterval(beat, LIVE_HEARTBEAT_MS)
    return () => clearInterval(id)
  }, [liveMatchId])

  // Rediseño 2027: marcador gigante que cuenta hacia arriba al entrar.
  const scoreA = useCountUp(hasScore ? Number(match.local_points) : 0, { enabled: hasScore, duration: 1100 })
  const scoreB = useCountUp(hasScore ? Number(match.visit_points) : 0, { enabled: hasScore, duration: 1100 })

  const sideStyle = team => {
    const bg = isValidHex(team?.primary_color) ? team.primary_color : '#0E0E10'
    return { '--side-bg': bg, '--side-fg': getContrastText(bg) } as CSSProperties
  }
  const dateObj = parseLocalDate(match?.date)
  const dateLabel = dateObj
    ? dateObj.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
    : match?.date

  return (
    <div className="app-layout">
      <Loader show={loading} label="Cargando..." />
      {match && league && (
        <main className="match-detail-container">
          <div className="match-detail-topbar">
            <Link to={`/${league.slug}/results`} className="match-detail-back fs-underline">
              ← Resultados
            </Link>
            <div className="match-detail-actions">
              {!isFinished && !isReview && !isLive && match.date && (
                <AddToCalendar mode="match" match={match} leagueName={league.name} leagueSlug={league.slug} />
              )}
              {user && (
                <Button variant="ghost" size="sm" onClick={() => setShowExport(true)}>Descargar imagen</Button>
              )}
            </div>
          </div>

          <section className={`md-board ${statusClass}`} aria-label="Marcador">
            <div className="md-tags">
              <span className={`md-status ${statusClass}`}>
                {isLive && <span className="fs-live md-live-dot" aria-hidden="true" />}
                {incident === 'forfeit' ? 'Forfeit' : isFinished ? 'Final' : isReview ? 'Por aprobar' : isLive ? 'En vivo' : isPostponed ? 'Pospuesto' : `Por jugar · ${match.hour?.slice(0, 5) || ''}`}
              </span>
              {match.type && match.type !== 'Regular' && (
                <span className="md-stage">{STAGE_LABELS[match.type]}</span>
              )}
            </div>

            <div className="md-sides">
              <Link to={`/${league.slug}/equipos/${match.local_team.id}`} className={`md-side left ${visitanteGano ? 'is-loss' : localGano ? 'is-win' : ''}`} style={sideStyle(match.local_team)}>
                <TeamLogo logoUrl={match.local_team.logo_url} name={match.local_team.name} alt="" className="md-logo" />
                <span className="md-name">{match.local_team.name}</span>
                <span className="md-score" aria-label={hasScore ? `${match.local_points} puntos` : undefined}>{hasScore ? scoreA : '–'}</span>
              </Link>

              <Link to={`/${league.slug}/equipos/${match.visit_team.id}`} className={`md-side right ${localGano ? 'is-loss' : visitanteGano ? 'is-win' : ''}`} style={sideStyle(match.visit_team)}>
                <span className="md-score" aria-label={hasScore ? `${match.visit_points} puntos` : undefined}>{hasScore ? scoreB : '–'}</span>
                <span className="md-name">{match.visit_team.name}</span>
                <TeamLogo logoUrl={match.visit_team.logo_url} name={match.visit_team.name} alt="" className="md-logo" />
              </Link>
            </div>

            <div className="md-meta">
              <span className="md-date">{dateLabel}</span>
              <span><VenueLink branch={match.branch} /></span>
              <span>{match.field?.name}</span>
              {match.hour && <span>{match.hour.slice(0, 5)} h</span>}
            </div>
          </section>

          {incident && (
            <section className={`md-incident is-${incident}`} aria-label="Aviso del partido">
              <b>{incidentText(match)}</b>
              {match.incident_note && <p>“{match.incident_note}”</p>}
            </section>
          )}

          {(isLive || plays.length > 0) && (
            <section className="match-detail-plays">
              <SectionHeader title={isLive ? 'Jugada por jugada · en vivo' : 'Jugada por jugada'} />
              <PlayByPlay plays={plays} localTeam={match.local_team} visitTeam={match.visit_team} live={isLive} />
            </section>
          )}

          <MatchDiscipline matchId={match.id} notes={match.referee_notes} localTeam={match.local_team} visitTeam={match.visit_team} leagueSlug={league.slug} />

          <section className="match-detail-h2h-card">
            <SectionHeader title="Historial entre estos equipos" />
            <HeadToHead matches={headToHead} localTeam={match.local_team} visitTeam={match.visit_team} />
          </section>

          <section className="match-detail-boxscore">
            {[match.local_team, match.visit_team].map(team => {
              const sections = buildTeamBoxScore(stats, team.id, STAT_SECTIONS)

              return (
                <div key={team.id} className="boxscore-team" style={sideStyle(team)}>
                  <h3 className="boxscore-team-title">
                    <TeamLogo logoUrl={team.logo_url} name={team.name} alt={team.name} className="boxscore-team-logo" />
                    {team.name}
                  </h3>

                  {sections.length === 0 ? (
                    <p className="boxscore-empty">Sin estadísticas registradas</p>
                  ) : (
                    sections.map(section => (
                      <div key={section.key} className="boxscore-section">
                        <span className="boxscore-section-label">{section.label}</span>
                        <ul className="boxscore-list">
                          {section.players.map(p => (
                            <li key={p.id} className="boxscore-row">
                              <Link to={`/${league.slug}/jugadores/${p.id}`} className="boxscore-player-link">
                                {p.photo ? (
                                  <img src={p.photo} alt={p.name} className="boxscore-player-photo" loading="lazy" />
                                ) : (
                                  <span className="boxscore-player-avatar">{getInitial(p.name)}</span>
                                )}
                                <span className="boxscore-player-name">
                                  {p.number != null && <span className="boxscore-player-number">#{p.number}</span>}
                                  {p.name}
                                </span>
                              </Link>
                              {p.value > 1 && <span className="boxscore-value">×{p.value}</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  )}
                </div>
              )
            })}
          </section>

          {showExport && (
            <MatchExportPanel
              onClose={() => setShowExport(false)}
              league={league}
              category={category}
              season={season}
              match={match}
              stats={stats}
              statSections={STAT_SECTIONS}
              mvpName={calculateMatchMVP(stats, statKeys)?.name}
            />
          )}
        </main>
      )}
    </div>
  )
}

export default MatchDetail
