import { useEffect, useState } from 'react'
import { useCategory } from '../../context/CategoryContext'
import { useLeague } from '../../context/LeagueContext'
import { useToast } from '../../context/ToastContext'

import MatchdaySelector from '../../components/Admin/MatchdaySelector'
import AttendanceMatchCard from '../../components/Admin/AttendanceMatchCard'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import CategorySwitcher from '../../components/filters/CategorySwitcher'
import { Button, PillGroup } from '../../components/ui'
import { sortPlayersByNumber } from '../../utils/sortPlayers'

import { getMatchesByMatchDayIds } from '../../services/match.service'
import { getMatchDaysByCategoryId } from '../../services/matchday.service'
import { getTeamsByCategoryId } from '../../services/team.service'
import { getAttendanceByMatchIds, setAttendance } from '../../services/attendance.service'

import './AttendanceManager.css'

function AttendanceManager() {
  const [matchdays, setMatchdays] = useState([])
  const { categories, category, setCategory } = useCategory()
  const [selectedMatchday, setSelectedMatchday] = useState(null)
  const toast = useToast()

  const [teams, setTeams] = useState([])
  const [teamsLoaded, setTeamsLoaded] = useState(false)
  const [attendanceByMatch, setAttendanceByMatch] = useState({})
  const [savingKey, setSavingKey] = useState(null)
  const [selectedMatchId, setSelectedMatchId] = useState('')
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const { league } = useLeague()

  useEffect(() => {
    if (!category) return

    async function loadMatchdays() {
      const matchdaysData = await getMatchDaysByCategoryId(category.id)
      const ids = matchdaysData.map(md => md.id)
      const allMatches = await getMatchesByMatchDayIds(ids)
      const matchesMap = {}
      allMatches.forEach(match => {
        if (!matchesMap[match.matchday_id]) {
          matchesMap[match.matchday_id] = []
        }
        matchesMap[match.matchday_id].push(match)
      })

      setMatchdays(
        matchdaysData.map(md => ({
          ...md,
          games: matchesMap[md.id] || []
        }))
      )
      setSelectedMatchday(matchdaysData[0])
    }

    loadMatchdays()
  }, [category?.id])

  useEffect(() => {
    if (!category) return

    async function loadTeams() {
      setTeamsLoaded(false)
      const teamsData = await getTeamsByCategoryId(category.id)
      setTeams(teamsData || [])
      setTeamsLoaded(true)
    }

    loadTeams()
  }, [category?.id])

  const currentMatchday = matchdays.find(md => md.id === selectedMatchday?.id)

  useEffect(() => {
    const gameIds = currentMatchday?.games?.map(g => g.id) || []
    if (!gameIds.length) {
      setAttendanceByMatch({})
      return
    }

    async function loadAttendance() {
      const rows = await getAttendanceByMatchIds(gameIds)
      const byMatch = {}
      rows.forEach(row => {
        if (!byMatch[row.match_id]) byMatch[row.match_id] = {}
        byMatch[row.match_id][row.player_id] = row
      })
      setAttendanceByMatch(byMatch)
    }

    loadAttendance()
  }, [currentMatchday?.id])

  async function handleToggle(match, player, teamId, present) {
    const key = `${match.id}_${player.id}`
    try {
      setSavingKey(key)
      const row = await setAttendance(match.id, player.id, teamId, category.id, present)
      setAttendanceByMatch(prev => ({
        ...prev,
        [match.id]: { ...(prev[match.id] || {}), [player.id]: row }
      }))
      setLastSavedAt(new Date())
    } catch (error) {
      console.error(error)
      toast.error('No se pudo actualizar la asistencia')
    } finally {
      setSavingKey(null)
    }
  }

  // "Marcar a todos presentes": solo los que aún no están presentes.
  async function handleMarkAll(match, team, players) {
    const missing = players.filter(p => attendanceByMatch[match.id]?.[p.id]?.present !== true)
    if (!missing.length) return
    try {
      setSavingKey(`${match.id}_all`)
      const rows = await Promise.all(missing.map(p => setAttendance(match.id, p.id, team.id, category.id, true)))
      setAttendanceByMatch(prev => {
        const forMatch = { ...(prev[match.id] || {}) }
        missing.forEach((p, i) => { forMatch[p.id] = rows[i] })
        return { ...prev, [match.id]: forMatch }
      })
      setLastSavedAt(new Date())
    } catch (error) {
      console.error(error)
      toast.error('No se pudo marcar la asistencia')
    } finally {
      setSavingKey(null)
    }
  }

  function getActivePlayers(teamId) {
    const team = teams.find(t => String(t.id) === String(teamId))
    return sortPlayersByNumber((team?.Player || []).filter(p => p.active))
  }

  const games = currentMatchday?.games || []
  const match = games.find(g => String(g.id) === selectedMatchId) || games[0]

  return (
    <div className="app-layout">
      <main className="attendance-manager-container">
        <AdminPageHeader eyebrow={currentMatchday?.name || category?.type} title="Asistencia">
          <p className="adm-head-help">
            Toca a cada jugador para marcarlo. El número se rellena cuando está presente; solo quien tiene asistencia puede sumar estadísticas en la captura.
          </p>
        </AdminPageHeader>

        <div className="attendance-filters">
          <CategorySwitcher categories={categories} active={category} onChange={setCategory} label="Editando categoría" />
          <MatchdaySelector matchdays={matchdays} value={selectedMatchday} onChange={md => { setSelectedMatchday(md); setSelectedMatchId('') }} />
          {games.length > 1 && (
            <PillGroup
              label="Partido"
              options={games.map(g => ({ value: String(g.id), label: `${g.local_team.name} · ${g.visit_team.name}` }))}
              value={String(match?.id ?? '')}
              onChange={setSelectedMatchId}
            />
          )}
        </div>

        {!currentMatchday ? (
          <p className="attendance-manager-empty">Selecciona una jornada para registrar asistencia</p>
        ) : !match ? (
          <p className="attendance-manager-empty">No hay partidos en esta jornada</p>
        ) : (
          <AttendanceMatchCard
            match={match}
            localPlayers={getActivePlayers(match.local_team.id)}
            visitPlayers={getActivePlayers(match.visit_team.id)}
            teamsLoaded={teamsLoaded}
            attendanceForMatch={attendanceByMatch[match.id] || {}}
            savingKey={savingKey}
            onToggle={handleToggle}
            onMarkAll={handleMarkAll}
          />
        )}

        <div className="adm-foot">
          <span className="adm-foot-note">
            {lastSavedAt
              ? `Guardado automático · último cambio a las ${lastSavedAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`
              : 'Cada cambio se guarda al instante'}
          </span>
          <Button variant="accent" arrow to={`/${league?.slug}/admin/editar`}>Ir a capturar resultados</Button>
        </div>
      </main>
    </div>
  )
}

export default AttendanceManager
