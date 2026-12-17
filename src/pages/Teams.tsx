import { useEffect } from 'react'
import { useState } from "react"

import CategorySwitcher from "../components/filters/CategorySwitcher"
import { TeamStripe, TeamStripeList } from "../components/team/TeamStripe"
import TeamFormStrip from "../components/team/TeamFormStrip"
import FollowTeamButton from "../components/team/FollowTeamButton"
import { useFavoriteTeam } from "../hooks/useFavoriteTeam"
import Loader from '../components/common/Loader'

import { useLeague } from '../context/LeagueContext'
import { useCategory } from '../context/CategoryContext'
import { useSeason } from '../context/SeasonContext'

import { getMatchDaysByCategoryId } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'
import { getTeamsByCategoryId } from '../services/team.service'
import { getCoachAssignmentsByLeagueId } from '../services/league_user.service.js'

import { calculateTable } from '../utils/calculateTable'
import { calculateTeamStats } from '../utils/calculateTeamStats'
import { calculateTeamGameLog } from '../utils/calculateTeamGameLog'
import { sortPlayersByNumber } from '../utils/sortPlayers'
import { isPlayoffStage, isScrimmage } from '../utils/matchStages'

import "./Teams.css"

function Teams() {
  const { league } = useLeague()
  const { categories, category, setCategory } = useCategory()
  const { isFavorite } = useFavoriteTeam()
  const { season } = useSeason()
  const [openId, setOpenId] = useState(null)
  const [matchdays, setMatchdays] = useState([])
  const [teams, setTeams] = useState([])
  const [, setLoadingMatchdays] = useState(true)
  const [coachesByTeamId, setCoachesByTeamId] = useState({})

  useEffect(() => {
    if (!category) return

    async function loadMatchdays() {
      try {
        setLoadingMatchdays(true)

        const teamsData = await getTeamsByCategoryId(category.id)
        const matchdaysData = await getMatchDaysByCategoryId(category.id)
        const ids = matchdaysData.map(md => md.id)
        const matches = await getMatchesByMatchDayIds(ids)

        const matchesMap = {}
        matches.forEach(match => {
          const id = match.matchday_id
          if (!matchesMap[id]) matchesMap[id] = []
          matchesMap[id].push(match)
        })

        const combined = matchdaysData.map(md => ({ ...md,
          games: matchesMap[md.id] || []
        }))

        setTeams(teamsData)
        setMatchdays(combined)

      } catch (err) {
        console.error(err)
      } finally {
        setLoadingMatchdays(false)
      }
    }

    loadMatchdays()
  }, [category?.id])

  useEffect(() => {
    if (!league?.id) return

    async function loadCoaches() {
      try {
        const assignments = await getCoachAssignmentsByLeagueId(league.id)
        const map = {}
        ;(assignments || []).forEach(a => { map[a.team_id] = a.user })
        setCoachesByTeamId(map)
      } catch (err) {
        console.error(err)
      }
    }

    loadCoaches()
  }, [league?.id])

    const regularSeasonMatches = matchdays
      .flatMap(md => md.games)
      .filter(m => !isPlayoffStage(m.type) && !isScrimmage(m.type))
    const standings = calculateTable(regularSeasonMatches, teams, league?.tiebreaker_config)
    const rankById = {}
    standings.forEach((row, index) => { rankById[row.id] = index })
    const sortedTeams = teams
      .filter(t => t.active !== false)
      .sort((a, b) => (rankById[a.id] ?? Infinity) - (rankById[b.id] ?? Infinity))

    const isDataLoading = !league || !matchdays.length
    const [showLoader, setShowLoader] = useState(true)
  
    useEffect(() => {
      if (!isDataLoading) {
        setShowLoader(false)
        return
      }
  
      setShowLoader(true)
  
      const timeout = setTimeout(() => {
        setShowLoader(false)
      }, 4000)
  
      return () => clearTimeout(timeout)
    }, [isDataLoading])

  return (
    <div className="app-layout">
      <Loader show={showLoader} label="Cargando..." />
      <main className="teams-container">
        <CategorySwitcher categories={categories} active={category} onChange={setCategory} title="Equipos" eyebrow={season?.name}/>
        {!isDataLoading && sortedTeams.length === 0 ? (
          <p className="empty-teams">Esta categoría aún no tiene equipos registrados</p>
        ) : (
          <TeamStripeList className="teams-stripes">
            {sortedTeams.map((team, index) => {
              const stats = calculateTeamStats(team.name, matchdays)
              const recentForm = calculateTeamGameLog(team.name, matchdays).slice(-5)
              const players = sortPlayersByNumber((team.Player || []).filter(p => p.active))
              const diff = stats.puntosFavor - stats.puntosContra
              const record = stats.empatados > 0
                ? `${stats.ganados}–${stats.perdidos}–${stats.empatados}`
                : `${stats.ganados}–${stats.perdidos}`
              const coach = coachesByTeamId[team.id]
              const rank = rankById[team.id]

              return (
                <TeamStripe
                  key={team.id}
                  team={team}
                  index={index}
                  tag={[isFavorite(team.id) ? '★ Mi equipo' : null, rank != null && stats.partidos > 0 ? `${rank + 1}º` : null, record].filter(Boolean).join(' · ')}
                  open={openId === team.id}
                  onToggle={() => setOpenId(prev => (prev === team.id ? null : team.id))}
                  stats={[
                    { label: 'Récord', value: record },
                    { label: 'A favor', value: stats.puntosFavor },
                    { label: 'En contra', value: stats.puntosContra },
                    { label: 'Diferencia', value: diff > 0 ? `+${diff}` : diff },
                  ]}
                  to={`/${league?.slug}/equipos/${team.id}`}
                >
                  <FollowTeamButton
                    className="teams-follow"
                    team={{ id: team.id, name: team.name, primary_color: team.primary_color, category_id: team.category_id ?? category?.id }}
                  />
                  <TeamFormStrip games={recentForm} />
                  <p className="teams-coach">Coach: <b>{coach ? coach.name : 'Sin asignar'}</b></p>
                  {players.length > 0 ? (
                    <ul className="teams-roster" aria-label={`Jugadores de ${team.name}`}>
                      {players.map(player => (
                        <li key={player.id}>
                          <span className="teams-roster-n">{player.number ?? '–'}</span>
                          {player.name}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="teams-coach">Sin jugadores registrados</p>
                  )}
                </TeamStripe>
              )
            })}
          </TeamStripeList>
        )}
      </main>
    </div>
  )
}

export default Teams
