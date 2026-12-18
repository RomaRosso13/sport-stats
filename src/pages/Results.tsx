import { useEffect, useMemo } from 'react'
import { useState } from "react"

import CategorySwitcher from "../components/filters/CategorySwitcher"
import ResultsDay from "../components/match/ResultDay"
import Loader from '../components/common/Loader'

import { useLeague } from '../context/LeagueContext'
import { useCategory } from '../context/CategoryContext'
import { useSeason } from '../context/SeasonContext'
import { useAuth } from '../context/AuthContext'

import { getMatchDaysByCategoryId } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'
import { getTeamsByCategoryId } from '../services/team.service'
import { getIndividualStatsByCategory } from '../services/individual_stats.service'
import { calculateMatchMVP } from '../utils/calculateMatchMVP'
import { calculateTable } from '../utils/calculateTable'
import { countsForStandings } from '../utils/matchStages'
import { ALL_STAT_KEYS } from '../constants/statFields'

import "./Results.css"

function Results() {
  const { league } = useLeague()
  const { categories, category, setCategory } = useCategory()
  const { season } = useSeason()
  const { user } = useAuth()
  const [matchdays, setMatchdays] = useState([])
  const [, setLoadingMatchdays] = useState(true)
  const [ teamData, setTeamData ] = useState([])
  const [mvpByMatch, setMvpByMatch] = useState({})
  const [statsByMatch, setStatsByMatch] = useState({})

  useEffect(() => {
    if (!category) return

    async function loadMatchdays() {
      try {
        setLoadingMatchdays(true)

        const [teams, matchdaysData, individualStats] = await Promise.all([
          getTeamsByCategoryId(category.id),
          getMatchDaysByCategoryId(category.id),
          getIndividualStatsByCategory(category.id)
        ])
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

        const statsByMatch = {}
        individualStats.forEach(row => {
          const id = row.match_id
          if (!statsByMatch[id]) statsByMatch[id] = []
          statsByMatch[id].push(row)
        })

        const mvpMap = {}
        matches.forEach(match => {
          mvpMap[match.id] = calculateMatchMVP(statsByMatch[match.id] || [], ALL_STAT_KEYS)
        })

        setMatchdays(combined)
        setTeamData(teams)
        setMvpByMatch(mvpMap)
        setStatsByMatch(statsByMatch)

      } catch (err) {
        console.error(err)
      } finally {
        setLoadingMatchdays(false)
      }
    }

    loadMatchdays()
  }, [category?.id])

  // Rediseño 2027: la jornada más reciente primero.
  const matchdaysWithResults = matchdays
    .filter(j => j.games.length > 0)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))

  const standingsById = useMemo(() => {
    const allMatches = matchdays.flatMap(j => j.games).filter(m => countsForStandings(m.type))
    const calculatedTable = calculateTable(allMatches, teamData, league?.tiebreaker_config)
    return Object.fromEntries(calculatedTable.map((row, i) => [row.id, { ...row, lugar: i + 1 }]))
  }, [matchdays, teamData])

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
      <main className="results-container">
        <CategorySwitcher categories={categories} active={category} onChange={setCategory} title="Resultados" eyebrow={season?.name}/>
        {matchdaysWithResults.length === 0 ? (
          <p className="empty-results">Aún no hay resultados</p>
        ) : (
          matchdaysWithResults.map(matchday => (
            <ResultsDay
              key={matchday.id}
              matchday={matchday}
              teams={teamData}
              mvpByMatch={mvpByMatch}
              standingsById={standingsById}
              statsByMatch={statsByMatch}
              allMatchdays={matchdays}
              league={league}
              category={category}
              season={season}
              canExport={!!user}
            />
          ))
        )}
      </main>
    </div>
  )
}

export default Results
