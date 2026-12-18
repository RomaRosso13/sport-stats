import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import CategorySwitcher from "../components/filters/CategorySwitcher"
import DivisionFilter from "../components/filters/DivisionFilter"
import PositionTable from "../components/team/PositionTable"
import StandingsExportPanel from '../components/team/StandingsExportPanel'
import Loader from '../components/common/Loader'
import { Button, SectionHeader, Segmented } from '../components/ui'
import PowerRanking from '../components/team/PowerRanking'
import PowerRankingExportPanel from '../components/team/PowerRankingExportPanel'
import { PlayoffRaceTable } from '../components/team/PlayoffRace'

import { useLeague } from '../context/LeagueContext'
import { useCategory } from '../context/CategoryContext'
import { useSeason } from '../context/SeasonContext'
import { useAuth } from '../context/AuthContext'

import { getMatchDaysByCategoryId } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'
import { getTeamsByCategoryId } from '../services/team.service'
import { getActiveDivisionsByCategoryId } from '../services/division.service'

import { calculateTable } from "../utils/calculateTable"
import { isPlayoffStage, isScrimmage } from "../utils/matchStages"
import { filterTeamsByDivision } from "../utils/divisionFilter"
import { getDivisionColorMap } from "../utils/divisionColors"
import { powerRanking } from "../utils/powerRanking"
import { playoffRace } from "../utils/playoffRace"

import "./Standings.css"

function Standings() {
    const { league } = useLeague()
    const { categories, category, setCategory } = useCategory()
    const { season } = useSeason()
    const { user } = useAuth()
    const [matchdays, setMatchdays] = useState([])
    const [teams, setTeams] = useState([])
    const [, setLoadingMatchdays] = useState(true)
    const [divisions, setDivisions] = useState([])
    const [activeDivisionId, setActiveDivisionId] = useState(null)

    useEffect(() => {
      setActiveDivisionId(null)

      if (!category) {
        setDivisions([])
        return
      }

      async function loadDivisions() {
        try {
          const data = await getActiveDivisionsByCategoryId(category.id)
          setDivisions(data || [])
        } catch (err) {
          console.error(err)
        }
      }

      loadDivisions()
    }, [category?.id])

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

          setTeams(teamsData || [])
          setMatchdays(combined)

        } catch (err) {
          console.error(err)
        } finally {
          setLoadingMatchdays(false)
        }
      }

      loadMatchdays()
    }, [category?.id])

    const regularSeasonMatchdays = matchdays.map(md => ({
      ...md,
      games: md.games.filter(m => !isPlayoffStage(m.type) && !isScrimmage(m.type))
    }))
    const matches = regularSeasonMatchdays.flatMap(j => j.games)
    const divisionTeams = filterTeamsByDivision(teams, activeDivisionId)
    // Se calcula con TODOS los equipos/partidos de la vista (para que el
    // récord del rival de un equipo desactivado siga siendo correcto), y
    // solo después se esconde la fila del equipo desactivado.
    const activeTeamIds = new Set(divisionTeams.filter(t => t.active !== false).map(t => t.id))
    // Los colores de división solo se muestran en "General" — si ya está
    // filtrado a una sola división, todas las filas serían del mismo color
    // y no aportaría nada.
    const showDivisionBadges = !activeDivisionId && divisions.length > 0
    const divisionColorById = getDivisionColorMap(divisions)
    const divisionNameById = Object.fromEntries(divisions.map(d => [d.id, d.name]))
    // La tabla de una división suma TODOS los partidos que haya jugado cada
    // equipo (incluyendo los de antes de tener división asignada, contra
    // cualquier rival) — no solo los jugados ya entre equipos de esa misma
    // división. Por eso aquí se usan `matches` (el set completo, igual que en
    // "General") y no un subconjunto filtrado; lo que sí cambia por división
    // es qué FILAS se muestran al final.
    const calculatedTable = calculateTable(matches, divisionTeams, league?.tiebreaker_config)
      .filter(row => activeTeamIds.has(row.id))
      .map(row => (showDivisionBadges && row.division_id)
        ? { ...row, divisionColor: divisionColorById[row.division_id], divisionName: divisionNameById[row.division_id] }
        : row
      )

  const isDataLoading = !league || !matchdays.length
  const [showLoader, setShowLoader] = useState(true)
  const [showExportPanel, setShowExportPanel] = useState(false)
  // Mejoras · C3 — Posiciones | Ranking de poder (?vista=ranking)
  const [params, setParams] = useSearchParams()
  const view = params.get('vista') === 'ranking' ? 'ranking' : 'posiciones'
  const setView = (v: string) => setParams(prev => {
    const p = new URLSearchParams(prev)
    if (v === 'ranking') p.set('vista', 'ranking')
    else p.delete('vista')
    return p
  }, { replace: true })
  const ranking = powerRanking(matches, divisionTeams.filter(t => t.active !== false))
  // Mejoras · C2 — carrera a playoffs (si la categoría tiene "Clasifican N").
  const spots = Number(category?.playoff_spots) || 0
  const race = spots ? playoffRace(matches, teams, spots) : {}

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
    <main className="standings-container">
      <CategorySwitcher categories={categories} active={category} onChange={setCategory} title="Tabla" eyebrow={season?.name}/>
      <DivisionFilter divisions={divisions} activeDivisionId={activeDivisionId} onChange={setActiveDivisionId}/>
      <div className="standings-view">
        <Segmented
          label="Vista"
          options={[{ value: 'posiciones', label: 'Posiciones' }, { value: 'ranking', label: 'Ranking de poder' }]}
          value={view}
          onChange={setView}
        />
      </div>
      <SectionHeader
        title={view === 'ranking' ? 'Ranking de poder' : 'Posiciones'}
        eyebrow="Temporada regular"
        action={user && (
          <Button variant="ghost" size="sm" onClick={() => setShowExportPanel(true)} disabled={isDataLoading || (view === 'ranking' && !ranking.length)}>
            Exportar imagen
          </Button>
        )}
      />
      {view === 'ranking'
        ? <PowerRanking rows={ranking} leagueSlug={league?.slug} />
        : <PositionTable table={calculatedTable} matchdays={regularSeasonMatchdays} />}
      {view !== 'ranking' && spots > 0 && (
        <PlayoffRaceTable rows={calculatedTable} race={race} spots={spots} perDivision={teams.some(t => t.division_id != null)} leagueSlug={league?.slug} />
      )}
    </main>
    {showExportPanel && view === 'ranking' && (
      <PowerRankingExportPanel
        onClose={() => setShowExportPanel(false)}
        league={league}
        category={category}
        season={season}
        rows={ranking}
      />
    )}
    {showExportPanel && view !== 'ranking' && (
      <StandingsExportPanel
        onClose={() => setShowExportPanel(false)}
        league={league}
        category={category}
        season={season}
        calculatedTable={calculatedTable}
        matchdays={regularSeasonMatchdays}
      />
    )}
  </div>
  )
}

export default Standings
