import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCategory } from '../../context/CategoryContext';
import { useLeague } from '../../context/LeagueContext'
import { useLeagueMembership } from '../../hooks/useLeagueMembership'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { useUndo } from '../../context/UndoContext'

import MatchdaySelector from '../../components/Admin/MatchdaySelector'
import FieldModeMatch from '../../components/Admin/FieldModeMatch'
import CaptureBoard from '../../components/Admin/CaptureBoard'
import MatchStatsGrid from '../../components/Admin/MatchStatsGrid'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { Button, Field, SectionHeader } from '../../components/ui'
import { parseLocalDate } from '../../utils/parseLocalDate'
import { sortPlayersByNumber } from '../../utils/sortPlayers'
import CategorySwitcher from '../../components/filters/CategorySwitcher';
import Loader from '../../components/common/Loader';

import { getMatchesByMatchDayIds, updateMatches } from '../../services/match.service'
import { getMatchDaysByCategoryId } from '../../services/matchday.service'
import { getTeamsByCategoryId } from '../../services/team.service'
import { getIndividualStatsByCategory, revertIndividualStatsForMatch, saveIndividualStatsForMatch, updateIndividualStatField } from '../../services/individual_stats.service'
import { generateMatchdaySummary, publishMatchdaySummary } from '../../services/matchday_summary.service'
import { getStatKeys, getStatLabels, getStatShort } from '../../constants/statFields'

import './MatchdayEditor.css'

type StatField = string

type StatEntry = {
  id: string
  playerId: number
  playerName: string
  playerNumber: number
  teamId: number
  teamLabel: string
  statKey: StatField
  amount: number
}

type StatsDraft = Record<number, StatEntry[]>

type PlayerStatsDelta = {
  matchId: number
  playerId: number
  teamId: number
  [stat: string]: number
}

// Rediseño 2027: `fieldMode` (ruta /admin/cancha) muestra un partido a la
// vez con controles grandes; el estado y el guardado son los mismos.

// B11: lo mínimo de un partido guardado para poder deshacer un guardado.
type SavedGame = { id: number; local_score?: number | string | null; away_score?: number | string | null; status?: string; submitted_by?: unknown; [key: string]: unknown }
function EditMatchday({ fieldMode = false }: { fieldMode?: boolean }) {
  const [matchdays, setMatchdays] = useState([]) // Jornadas con Partidos
  const { categories, category, setCategory } = useCategory()
  const [selectedMatchday, setSelectedMatchday] = useState(null)
  const { league } = useLeague()
  const { isReferee, isFullAdmin, userId } = useLeagueMembership()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const toast = useToast()
  const undo = useUndo()
  // B11: cómo quedó guardado cada partido (para poder deshacer un guardado).
  const savedGamesRef = useRef<Record<string, SavedGame>>({})
  const statLabels = getStatLabels(league)
  const statKeys = getStatKeys(league)
  const statShort = getStatShort(league)
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [isDirty, setIsDirty] = useState(false)

  const [summaryDraft, setSummaryDraft] = useState('')
  const [generatingSummary, setGeneratingSummary] = useState(false)
  const [publishingSummary, setPublishingSummary] = useState(false)
  const [summaryError, setSummaryError] = useState('')
  const [summaryPublished, setSummaryPublished] = useState(false)

  const [teams, setTeams] = useState([])
  const [statsByMatch, setStatsByMatch] = useState({})
  const [statsDraft, setStatsDraft] = useState<StatsDraft>({})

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
        // El marcador editable (local_score/away_score) se hidrata aquí,
        // para que el modo cancha pueda guardar partidos que nunca se
        // mostraron en pantalla.
        matchesMap[match.matchday_id].push({
          ...match,
          local_score: match.local_score ?? match.local_points,
          away_score: match.away_score ?? match.visit_points
        })
      })

      const loadedGames = Object.values(matchesMap).flat() as SavedGame[]
      loadedGames.forEach(m => { savedGamesRef.current[m.id] = { ...m } })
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

  async function loadRostersAndStats() {
    if (!category) return

    const [teamsData, statsData] = await Promise.all([
      getTeamsByCategoryId(category.id),
      getIndividualStatsByCategory(category.id)
    ])

    setTeams(teamsData || [])

    const byMatch = {}
    ;(statsData || []).forEach(row => {
      if (row.match_id != null) {
        if (!byMatch[row.match_id]) byMatch[row.match_id] = []
        byMatch[row.match_id].push(row)
      }
    })
    setStatsByMatch(byMatch)
  }

  useEffect(() => {
    loadRostersAndStats()
  }, [category?.id])

  // Limpia el borrador de estadísticas al cambiar de jornada
  useEffect(() => {
    setStatsDraft({})
  }, [selectedMatchday?.id])

  // Precarga el resumen ya publicado (si existe) al cambiar de jornada
  useEffect(() => {
    setSummaryDraft(selectedMatchday?.summary || '')
    setSummaryError('')
    setSummaryPublished(false)
  }, [selectedMatchday?.id])

  function addStatEntry(matchId: number, entry: Omit<StatEntry, 'id'>) {
    setIsDirty(true)
    setStatsDraft(prev => {
      const matchEntries = prev[matchId] || []
      const existingIndex = matchEntries.findIndex(e =>
        String(e.playerId) === String(entry.playerId) && e.statKey === entry.statKey
      )

      let updatedEntries: StatEntry[]
      if (existingIndex >= 0) {
        updatedEntries = matchEntries.map((e, i) =>
          i === existingIndex ? { ...e, amount: e.amount + entry.amount } : e
        )
      } else {
        updatedEntries = [...matchEntries, { id: window.crypto.randomUUID(), ...entry }]
      }

      return { ...prev, [matchId]: updatedEntries }
    })
  }

  function removeStatEntry(matchId: number, entryId: string) {
    setIsDirty(true)
    setStatsDraft(prev => ({
      ...prev,
      [matchId]: (prev[matchId] || []).filter(e => e.id !== entryId)
    }))
  }

  async function handleUpdateSavedStat(rowId: number, statKey: StatField, amount: number) {
    try {
      await updateIndividualStatField(rowId, statKey, amount)
      await loadRostersAndStats()
    } catch (error) {
      console.error(error)
      toast.error('Error al actualizar la estadística')
    }
  }

  function handlePlayerCreated(newPlayer) {
    setTeams(prev =>
      prev.map(team =>
        team.id === newPlayer.team_id
          ? { ...team, Player: [...(team.Player || []), newPlayer] }
          : team
      )
    )
  }

  const currentMatchday = matchdays.find( md => md.id === selectedMatchday?.id)

  const allGamesFinished = !!currentMatchday?.games?.length &&
    currentMatchday.games.every(g => g.status === 'Terminado')

  async function handleGenerateSummary() {
    if (!currentMatchday) return

    try {
      setGeneratingSummary(true)
      setSummaryError('')
      setSummaryPublished(false)
      const summary = await generateMatchdaySummary(currentMatchday.id)
      setSummaryDraft(summary)
    } catch (error) {
      console.error(error)
      setSummaryError(error.message || 'No se pudo generar el resumen')
    } finally {
      setGeneratingSummary(false)
    }
  }

  async function handlePublishSummary() {
    if (!currentMatchday) return

    try {
      setPublishingSummary(true)
      setSummaryError('')
      await publishMatchdaySummary(currentMatchday.id, summaryDraft)
      setMatchdays(prev =>
        prev.map(md => md.id === currentMatchday.id ? { ...md, summary: summaryDraft } : md)
      )
      setSummaryPublished(true)
      setTimeout(() => setSummaryPublished(false), 2000)
    } catch (error) {
      console.error(error)
      setSummaryError(error.message || 'No se pudo publicar el resumen')
    } finally {
      setPublishingSummary(false)
    }
  }

  // Advierte al cerrar/recargar la pestaña si hay cambios sin guardar.
  useEffect(() => {
    function handleBeforeUnload(e) {
      if (!isDirty) return
      e.preventDefault()
      e.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  // Advierte al navegar a otra pantalla dentro de la app (links del Header/Footer)
  // si hay cambios sin guardar.
  useEffect(() => {
    function handleClickCapture(e) {
      if (!isDirty) return

      const link = e.target.closest('a')
      if (!link || link.target === '_blank') return

      const destination = new URL(link.href, window.location.href)
      if (destination.pathname === window.location.pathname) return

      // A diferencia de window.confirm (síncrono, bloqueante), nuestro modal
      // es async — hay que bloquear la navegación de una vez y, si confirma,
      // navegar nosotros mismos después (en vez de dejar seguir el click).
      e.preventDefault()
      e.stopPropagation()

      confirm({
        title: '¿Salir sin guardar?',
        message: 'Tienes cambios sin guardar. Si sales de esta pantalla, todos los datos no guardados se perderán. ¿Deseas continuar?',
        confirmLabel: 'Salir sin guardar',
        danger: true
      }).then(confirmed => {
        if (confirmed) navigate(destination.pathname + destination.search)
      })
    }

    document.addEventListener('click', handleClickCapture, true)
    return () => document.removeEventListener('click', handleClickCapture, true)
  }, [isDirty, confirm, navigate])

function handleMatchChange(matchdayId, updatedMatch) {
  setIsDirty(true)
  setMatchdays(prev =>
    prev.map(md =>
      md.id === matchdayId
        ? { ...md, games: md.games.map(m => (m.id === updatedMatch.id ? updatedMatch : m)) }
        : md
    )
  )
}

// Mejoras · A2 + B5: el modo cancha ya guardó el cambio en la base de datos;
// solo se refleja en pantalla (no cuenta como "cambios sin guardar").
function handleMatchSynced(matchdayId, updatedMatch) {
  // Lo que llega del modo cancha ya está guardado.
  savedGamesRef.current[updatedMatch.id] = { ...(savedGamesRef.current[updatedMatch.id] || {}), ...updatedMatch }
  setMatchdays(prev =>
    prev.map(md =>
      md.id === matchdayId
        ? { ...md, games: md.games.map(m => (m.id === updatedMatch.id ? { ...m, ...updatedMatch } : m)) }
        : md
    )
  )
}

function getActivePlayers(teamId) {
  const team = teams.find(t => String(t.id) === String(teamId))
  return sortPlayersByNumber((team?.Player || []).filter(p => p.active))
}

// B11: después de guardar, el aviso permite regresar marcadores, estatus y
// estadísticas a como estaban antes de tocar "Guardar".
function offerUndoSave(matchdayId, games, statEntries: PlayerStatsDelta[]) {
  const before = games.map(g => savedGamesRef.current[g.id]).filter(Boolean)
  const changed = games.filter(g => {
    const b = savedGamesRef.current[g.id]
    return b && (String(b.local_score ?? '') !== String(g.local_score ?? '') || String(b.away_score ?? '') !== String(g.away_score ?? '') || b.status !== g.status)
  })
  games.forEach(g => { savedGamesRef.current[g.id] = { ...g } })
  if (!changed.length && !statEntries.length) return
  const parts = [
    changed.length && `${changed.length} partido${changed.length === 1 ? '' : 's'}`,
    statEntries.length && `${statEntries.length} jugador${statEntries.length === 1 ? '' : 'es'} con estadísticas`
  ].filter(Boolean)
  const categoryId = category.id
  undo.done({
    title: 'Jornada guardada',
    detail: parts.join(' · '),
    doneTitle: 'Listo, la jornada quedó como estaba',
    revert: async () => {
      if (changed.length) await updateMatches(changed.map(g => before.find(b => b.id === g.id)).filter(Boolean), userId)
      if (statEntries.length) await revertIndividualStatsForMatch(categoryId, statEntries)
      before.forEach(b => { savedGamesRef.current[b.id] = { ...b } })
      setMatchdays(prev => prev.map(md => (md.id === matchdayId
        ? { ...md, games: md.games.map(m => before.find(b => b.id === m.id) || m) }
        : md)))
      await loadRostersAndStats()
    }
  })
}

async function handleSave() {
  if (!currentMatchday) return

  try {
    setSaving(true)
    setSaveSuccess(false)

    await updateMatches(currentMatchday.games, userId)

    const perMatchPlayer: Record<string, PlayerStatsDelta> = {}
    Object.entries(statsDraft).forEach(([matchIdKey, matchEntries]) => {
      const matchId = Number(matchIdKey)

      matchEntries.forEach(entry => {
        const key = `${matchId}_${entry.playerId}`
        if (!perMatchPlayer[key]) {
          perMatchPlayer[key] = {
            matchId,
            playerId: entry.playerId,
            teamId: entry.teamId
          }
        }
        perMatchPlayer[key][entry.statKey] = (perMatchPlayer[key][entry.statKey] || 0) + entry.amount
      })
    })

    const statEntries = Object.values(perMatchPlayer)
    if (statEntries.length) {
      await saveIndividualStatsForMatch(category.id, statEntries)
    }

    setStatsDraft({})
    await loadRostersAndStats()

    setIsDirty(false)
    setSaveSuccess(true)
    offerUndoSave(currentMatchday.id, currentMatchday.games, statEntries)

    // Oculta success después de 2s
    setTimeout(() => setSaveSuccess(false), 2000)

  } catch (error) {
    console.error('Supabase error:', error.message)
    toast.error('Error al guardar los cambios')
  } finally {
    setSaving(false)
  }
}


  const renderStats = match => (
    <MatchStatsGrid
      match={match}
      localPlayers={getActivePlayers(match.local_team.id)}
      visitPlayers={getActivePlayers(match.visit_team.id)}
      entries={statsDraft[match.id] || []}
      savedStats={statsByMatch[match.id] || []}
      statLabels={statLabels}
      statKeys={statKeys}
      onAddEntry={addStatEntry}
      onRemoveEntry={removeStatEntry}
      onPlayerCreated={handlePlayerCreated}
      canManageSavedStats={isFullAdmin}
      onUpdateSavedStat={handleUpdateSavedStat}
    />
  )

  const matchdayDate = parseLocalDate(currentMatchday?.date)
  const eyebrow = currentMatchday
    ? [currentMatchday.name, matchdayDate?.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')].filter(Boolean).join(' · ')
    : category?.type

  return (
    <div className='app-layout'>
    <Loader show={saving} label="Cargando..." />
      <main className="matchday-editor-container">
        <AdminPageHeader
          eyebrow={eyebrow}
          title={fieldMode ? 'Modo cancha' : 'Capturar resultados'}
          actions={
            <Button variant="ghost" size="sm" to={`/${league?.slug}/admin/${fieldMode ? 'editar' : 'cancha'}`}>
              {fieldMode ? 'Ver en escritorio' : 'Abrir modo cancha'}
            </Button>
          }
        />

        <div className="capture-filters">
          <CategorySwitcher categories={categories} active={category} onChange={setCategory} label="Editando categoría" />
          <MatchdaySelector matchdays={matchdays} value={selectedMatchday} onChange={setSelectedMatchday}/>
        </div>

        {currentMatchday && fieldMode ? (
          <FieldModeMatch
            key={currentMatchday.id}
            matches={currentMatchday.games}
            isReferee={isReferee}
            userId={userId}
            onSync={updatedMatch => handleMatchSynced(currentMatchday.id, updatedMatch)}
            getPlayers={getActivePlayers}
            categoryId={category?.id}
            statLabels={statLabels}
            statKeys={statKeys}
            statShort={statShort}
          />
        ) : currentMatchday ? (
          <CaptureBoard
            key={currentMatchday.id}
            matches={currentMatchday.games}
            isReferee={isReferee}
            onChange={updatedMatch => handleMatchChange(currentMatchday.id, updatedMatch)}
            renderStats={renderStats}
          />
        ) : (
          <p className="matchday-editor-empty">
            Selecciona una jornada para registrar sus resultados
          </p>
        )}

        {isFullAdmin && currentMatchday && !fieldMode && (
          <section className="summary-section">
            <SectionHeader
              title="Crónica de la jornada"
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleGenerateSummary}
                  disabled={!allGamesFinished || generatingSummary}
                  icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" /></svg>}
                >
                  {generatingSummary ? 'Generando…' : 'Generar borrador con IA'}
                </Button>
              }
            />
            {!allGamesFinished && (
              <p className="summary-hint">Todos los partidos deben estar "Terminado" para generar el borrador.</p>
            )}
            {summaryError && <p className="summary-error" role="alert">{summaryError}</p>}
            <Field
              as="textarea"
              label="Texto (puedes editarlo antes de publicar)"
              rows={4}
              value={summaryDraft}
              onChange={e => setSummaryDraft(e.target.value)}
              placeholder="Escribe la crónica o genera un borrador con IA."
            />
            <div className="summary-publish-action">
              {summaryPublished && <span className="save-success">✓ Crónica publicada</span>}
              <Button
                variant="ghost"
                onClick={handlePublishSummary}
                disabled={publishingSummary || !summaryDraft.trim()}
              >
                {publishingSummary ? 'Publicando…' : 'Publicar crónica'}
              </Button>
            </div>
          </section>
        )}

        {!fieldMode && (
        <div className="save-action" role="region" aria-label="Guardar cambios">
          {isDirty && !saveSuccess && <span className="save-hint is-dirty">Cambios sin guardar</span>}
          {saveSuccess && (
            <span className="save-toast" role="status">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
              Resultado guardado · la tabla ya se actualizó
            </span>
          )}
          {!saveSuccess && !isDirty && !currentMatchday?.games?.length && (
            <span className="save-hint">Selecciona una jornada con partidos para poder guardar</span>
          )}
          <Button
            variant="accent"
            onClick={handleSave}
            disabled={saving || !currentMatchday?.games?.length}
          >
            {saving ? 'Guardando…' : 'Guardar resultados'}
          </Button>
        </div>
        )}
      </main>
    </div>
  )
}

export default EditMatchday
