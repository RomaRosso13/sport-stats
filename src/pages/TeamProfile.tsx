import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import type { CSSProperties } from 'react'

import Loader from '../components/common/Loader'
import TeamStats from '../components/team/TeamStats'
import StatsTable from '../components/team/StatsTable'
import ScoreLine from '../components/match/ScoreLine'
import { Dorsal, DorsalGrid } from '../components/player/Dorsal'
import { SectionHeader } from '../components/ui'
import TeamLogo from '../components/common/TeamLogo'
import TeamGameLogChart from '../components/team/TeamGameLogChart'
import FollowTeamButton from '../components/team/FollowTeamButton'
import AddToCalendar from '../components/common/AddToCalendar'
import TeamOffenseDefenseChart from '../components/team/TeamOffenseDefenseChart'
import TeamLeagueComparison from '../components/team/TeamLeagueComparison'
import TeamHistory from '../components/history/TeamHistory'
import { TeamPlayoffOutlook } from '../components/team/PlayoffRace'

import { useLeague } from '../context/LeagueContext'

import { getTeamById } from '../services/team.service'
import { getMatchDaysByCategoryId } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'
import { getIndividualStatsByCategory } from '../services/individual_stats.service'
import { getCoachAssignmentsByLeagueId } from '../services/league_user.service.js'

import { calculateTeamStats } from '../utils/calculateTeamStats'
import { calculateTeamGameLog } from '../utils/calculateTeamGameLog'
import { sumTeamStats, calculateLeagueMaxes } from '../utils/calculateTeamOffenseDefense'
import { calculateLeagueAverage } from '../utils/calculateLeagueAverage'
import { classifyTopPlayersByStats } from '../utils/classifyTopPlayersByStats'
import { sortPlayersByNumber } from '../utils/sortPlayers'
import { getContrastText, isValidHex } from '../utils/colorMath'
import { parseLocalDate } from '../utils/parseLocalDate'
import { ALL_STAT_KEYS, getStatKeys, getStatLabels, getStatSide } from '../constants/statFields'

import './TeamProfile.css'

function TeamProfile() {
  const { league } = useLeague()
  const { teamId } = useParams()
  const statLabels = getStatLabels(league)
  const statKeys = getStatKeys(league)
  const STAT_SECTIONS = statKeys.map(key => ({ key, title: statLabels[key] }))
  const offenseKeys = statKeys.filter(k => getStatSide(league, k) === 'ofensa')
  const defenseKeys = statKeys.filter(k => getStatSide(league, k) === 'defensa')

  const [team, setTeam] = useState(null)
  const [schedule, setSchedule] = useState([])
  const [teamStats, setTeamStats] = useState(null)
  const [gameLog, setGameLog] = useState([])
  const [offenseDefense, setOffenseDefense] = useState({ totals: {}, leagueMaxes: {}, hasData: true })
  const [leagueAverage, setLeagueAverage] = useState(0)
  const [leaderboards, setLeaderboards] = useState({})
  const [loading, setLoading] = useState(true)
  const [coach, setCoach] = useState(null)

  useEffect(() => {
    if (!teamId) return

    async function loadTeamProfile() {
      try {
        setLoading(true)

        const teamData = await getTeamById(teamId)
        setTeam(teamData)

        const matchdaysData = await getMatchDaysByCategoryId(teamData.category_id)
        const ids = matchdaysData.map(md => md.id)
        const matches = await getMatchesByMatchDayIds(ids)

        const matchdayById = {}
        matchdaysData.forEach(md => { matchdayById[md.id] = md })

        const teamMatches = matches
          .filter(m =>
            String(m.local_team_id) === String(teamId) ||
            String(m.visit_team_id) === String(teamId)
          )
          .map(m => ({
            ...m,
            matchday_name: matchdayById[m.matchday_id]?.name
          }))
          .sort((a, b) => (a.date || '').localeCompare(b.date || ''))

        setSchedule(teamMatches)

        const matchdaysWithGames = matchdaysData.map(md => ({
          ...md,
          games: matches.filter(m => m.matchday_id === md.id)
        }))
        setTeamStats(calculateTeamStats(teamData.name, matchdaysWithGames))
        setGameLog(calculateTeamGameLog(teamData.name, matchdaysWithGames))
        setLeagueAverage(calculateLeagueAverage(matches))

        const individualStats = await getIndividualStatsByCategory(teamData.category_id)
        const teamPlayerStats = individualStats.filter(
          row => String(row.team_id) === String(teamId)
        )
        setLeaderboards(
          classifyTopPlayersByStats(teamPlayerStats, ALL_STAT_KEYS, 3)
        )

        const offenseDefenseKeys = ALL_STAT_KEYS
        setOffenseDefense({
          totals: sumTeamStats(teamPlayerStats, offenseDefenseKeys),
          leagueMaxes: calculateLeagueMaxes(individualStats, offenseDefenseKeys),
          hasData: individualStats.length > 0
        })

      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    loadTeamProfile()
  }, [teamId])

  useEffect(() => {
    if (!league?.id || !teamId) return

    async function loadCoach() {
      try {
        const assignments = await getCoachAssignmentsByLeagueId(league.id)
        const match = (assignments || []).find(a => String(a.team_id) === String(teamId))
        setCoach(match?.user || null)
      } catch (err) {
        console.error(err)
      }
    }

    loadCoach()
  }, [league?.id, teamId])

  const activePlayers = sortPlayersByNumber((team?.Player || []).filter(p => p.active))

  // Rediseño 2027: la cabecera es una franja gigante del color del equipo.
  const heroBg = isValidHex(team?.primary_color) ? team.primary_color : '#0E0E10'
  const heroStyle = { '--hero-bg': heroBg, '--hero-fg': getContrastText(heroBg) } as CSSProperties
  const record = teamStats
    ? (teamStats.empatados > 0
        ? `${teamStats.ganados}–${teamStats.perdidos}–${teamStats.empatados}`
        : `${teamStats.ganados}–${teamStats.perdidos}`)
    : null
  const shortDate = date => {
    const d = parseLocalDate(date)
    return d ? d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : date
  }

  return (
    <div className="app-layout">
      <Loader show={loading} label="Cargando..." />
      {team && (
        <main className="team-profile-container">
          <Link to={`/${league.slug}/equipos`} className="team-profile-back fs-underline">
            ← Equipos
          </Link>

          <header className="tp-hero" style={heroStyle}>
            <div className="tp-hero-text">
              <span className="tp-hero-eyebrow">
                {[team.category?.type, `Coach: ${coach ? coach.name : 'Sin asignar'}`].filter(Boolean).join(' · ')}
              </span>
              <h1 className="tp-hero-name fs-mask"><span>{team.name}</span></h1>
              {record && teamStats.partidos > 0 && (
                <span className="tp-hero-record">
                  <b>{record}</b> en {teamStats.partidos} partido{teamStats.partidos === 1 ? '' : 's'}
                </span>
              )}
              <div className="tp-hero-actions">
                <FollowTeamButton
                  team={{ id: team.id, name: team.name, primary_color: team.primary_color, category_id: team.category_id }}
                />
                <AddToCalendar mode="team" team={{ id: team.id, name: team.name }} matches={schedule} leagueName={league?.name} leagueSlug={league?.slug} />
                <Link to={`/${league.slug}/comparar?a=${team.id}&cat=${team.category_id}`} className="tp-hero-compare">
                  Comparar
                </Link>
              </div>
            </div>
            <TeamLogo logoUrl={team.logo_url} name={team.name} alt="" className="tp-hero-logo fs-pop" />
          </header>

          <div className="team-profile-layout">
            <div className="team-profile-main">
              <section className="tp-section">
                <SectionHeader title="Récord" />
                {teamStats && <TeamStats stats={teamStats} />}

                {teamStats && teamStats.partidos > 0 && (
                  <div className="tp-sub">
                    <TeamLeagueComparison
                      teamAvgFor={Number((teamStats.puntosFavor / teamStats.partidos).toFixed(1))}
                      teamAvgAgainst={Number((teamStats.puntosContra / teamStats.partidos).toFixed(1))}
                      leagueAverage={leagueAverage}
                    />
                  </div>
                )}
              </section>

              <section className="tp-section">
                <SectionHeader title="Rendimiento" />
                <TeamGameLogChart games={gameLog} />
                <div className="tp-sub">
                  <TeamOffenseDefenseChart
                    totals={offenseDefense.totals}
                    leagueMaxes={offenseDefense.leagueMaxes}
                    statLabels={statLabels}
                    hasData={offenseDefense.hasData}
                    offenseKeys={offenseKeys}
                    defenseKeys={defenseKeys}
                  />
                </div>
              </section>

              <section className="tp-section">
                <SectionHeader title="Calendario" eyebrow={schedule.length ? `${schedule.length} partidos` : undefined} />
                {schedule.length === 0 ? (
                  <p className="profile-empty">Aún no hay partidos programados</p>
                ) : (
                  <div className="team-schedule-list">
                    {schedule.map((match, index) => (
                      <ScoreLine
                        key={match.id}
                        match={match}
                        size="sm"
                        resultFor={team.id}
                        index={Math.min(index, 10)}
                        meta={[match.matchday_name, shortDate(match.date), match.field?.name].filter(Boolean).join(' · ')}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="team-profile-side">
              <TeamPlayoffOutlook className="tp-section" teamId={team.id} categoryId={team.category_id} />

              <section className="tp-section">
                <SectionHeader title="Líderes" />
                <div className="team-leaders-list">
                  {STAT_SECTIONS.map((section, i) => (
                    <StatsTable
                      key={section.key}
                      title={section.title}
                      statKey={section.key}
                      data={leaderboards[section.key]}
                      index={i}
                    />
                  ))}
                </div>
              </section>
            </div>
          </div>

          <TeamHistory className="tp-section" leagueId={league.id} leagueSlug={league.slug} lineageKey={team.lineage_key} teamName={team.name} />

          <section className="tp-section tp-roster">
            <SectionHeader title="Roster" eyebrow={`${activePlayers.length} jugador${activePlayers.length === 1 ? '' : 'es'}`} />
            {activePlayers.length === 0 ? (
              <p className="profile-empty">Sin jugadores registrados</p>
            ) : (
              <DorsalGrid min={170}>
                {activePlayers.map((player, index) => (
                  <Dorsal
                    key={player.id}
                    number={player.number}
                    name={player.name}
                    detail={player.position}
                    color={team.primary_color}
                    to={`/${league.slug}/jugadores/${player.id}`}
                    index={Math.min(index, 12)}
                  />
                ))}
              </DorsalGrid>
            )}
          </section>
        </main>
      )}
    </div>
  )
}

export default TeamProfile
