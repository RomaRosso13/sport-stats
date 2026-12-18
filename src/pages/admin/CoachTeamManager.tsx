import type { CSSProperties } from 'react'
import { getContrastText, isTooLightForPaper, isValidHex } from '../../utils/colorMath'
import { useEffect, useMemo, useState } from 'react'

import { useLeague } from '../../context/LeagueContext'
import { useLeagueMembership } from '../../hooks/useLeagueMembership'
import { useToast } from '../../context/ToastContext'
import { useUndo } from '../../context/UndoContext'
import { reinsert } from '../../utils/undoQueue'

import TeamFormModal from '../../components/Admin/TeamFormModal'
import PlayerFormModal from '../../components/Admin/PlayerFormModal'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { ScoreLine } from '../../components/match/ScoreLine'
import { Button, SectionHeader } from '../../components/ui'
import EligibilityPanel from '../../components/Admin/EligibilityPanel'
import { hasAnyRule, normalizeRules } from '../../utils/eligibility'

import { getTeamsByIds } from '../../services/team.service.js'
import { setPlayerActive, deletePlayer } from '../../services/player.service.js'
import { getMatchDaysByCategoryId } from '../../services/matchday.service'
import { getMatchesByMatchDayIds } from '../../services/match.service'
import { countsForStandings } from '../../utils/matchStages'
import { calculateTable } from '../../utils/calculateTable'
import { sortPlayersByNumber } from '../../utils/sortPlayers'

import './CoachTeamManager.css'

const CATEGORY_LABELS = {
  Mixto: 'Mixto',
  Femenil: 'Femenil',
  Varonil: 'Varonil'
}

// Rediseño 2027 · Mi equipo (maqueta "AdminMiEquipo"): portada del color
// del equipo con récord, lugar en la tabla y tamaño del roster; el roster
// como dorsales gigantes (toca uno para ver sus opciones) y, al lado, el
// jugador elegido y el próximo partido.
function coachHeroStyle(team) {
  const bg = isValidHex(team?.primary_color) ? team.primary_color : '#0E0E10'
  const ink = isValidHex(team?.primary_color) && !isTooLightForPaper(team.primary_color) ? team.primary_color : 'var(--ink)'
  return { '--hero-bg': bg, '--hero-fg': getContrastText(bg), '--team-c': ink } as CSSProperties
}

function hasNumber(player) {
  return player.number !== null && player.number !== undefined && String(player.number).trim() !== ''
}

function CoachTeamManager() {
  const { league } = useLeague()
  const { teamIds, loading: membershipLoading } = useLeagueMembership()
  const toast = useToast()
  const undo = useUndo()

  const [teams, setTeams] = useState([])
  const [loadingTeams, setLoadingTeams] = useState(true)
  const [selectedTeamId, setSelectedTeamId] = useState(null)

  const [showTeamModal, setShowTeamModal] = useState(false)
  const [editingPlayer, setEditingPlayer] = useState(null)
  const [showPlayerModal, setShowPlayerModal] = useState(false)
  const [selectedPlayerId, setSelectedPlayerId] = useState(null)
  const [categoryMatches, setCategoryMatches] = useState([])

  useEffect(() => {
    if (membershipLoading) return

    if (!teamIds.length) {
      setTeams([])
      setLoadingTeams(false)
      return
    }

    async function loadTeams() {
      try {
        setLoadingTeams(true)
        const data = await getTeamsByIds(teamIds)
        setTeams(data || [])
        setSelectedTeamId(prev => (prev && data.some(t => t.id === prev)) ? prev : (data[0]?.id ?? null))
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingTeams(false)
      }
    }

    loadTeams()
  }, [membershipLoading, teamIds.join(',')])

  const selectedTeam = teams.find(t => t.id === selectedTeamId)

  // Partidos de la categoría del equipo: récord, lugar y próximo partido.
  useEffect(() => {
    const categoryId = selectedTeam?.category_id
    if (!categoryId) { setCategoryMatches([]); return }
    let cancelled = false
    getMatchDaysByCategoryId(categoryId)
      .then(mds => (mds.length ? getMatchesByMatchDayIds(mds.map(md => md.id)) : []))
      .then(list => { if (!cancelled) setCategoryMatches(list || []) })
      .catch(err => console.error(err))
    return () => { cancelled = true }
  }, [selectedTeam?.category_id])

  const summary = useMemo(() => {
    if (!selectedTeam) return null
    const id = selectedTeam.id
    const table = calculateTable(categoryMatches.filter(m => countsForStandings(m.type)), [], league?.tiebreaker_config)
      .filter(row => selectedTeam.division_id == null || row.division_id === selectedTeam.division_id)
    const index = table.findIndex(row => String(row.id) === String(id))
    const row = index >= 0 ? table[index] : null
    const next = categoryMatches
      .filter(m => m.status === 'Pendiente' && (String(m.local_team?.id) === String(id) || String(m.visit_team?.id) === String(id)))
      .sort((a, b) => `${a.date || ''} ${a.hour || ''}`.localeCompare(`${b.date || ''} ${b.hour || ''}`))[0] || null
    return {
      record: row ? `${row.g}–${row.p}${row.e ? `–${row.e}` : ''}` : '0–0',
      place: row && row.pj > 0 ? `${index + 1}º` : '–',
      next
    }
  }, [selectedTeam, categoryMatches, league?.tiebreaker_config])

  function handleTeamSaved(savedTeam) {
    setTeams(prev => prev.map(t => t.id === savedTeam.id ? { ...t, ...savedTeam } : t))
  }

  function handlePlayerSaved(savedPlayer) {
    setTeams(prev => prev.map(t => {
      if (t.id !== selectedTeamId) return t

      const players = t.Player || []
      const exists = players.some(p => p.id === savedPlayer.id)

      return {
        ...t,
        Player: exists
          ? players.map(p => p.id === savedPlayer.id ? savedPlayer : p)
          : [...players, savedPlayer]
      }
    }))
  }

  async function handleToggleActive(player) {
    try {
      const updated = await setPlayerActive(player.id, !player.active)
      handlePlayerSaved(updated)
    } catch (err) {
      console.error(err)
      toast.error('No se pudo actualizar el estado del jugador')
    }
  }

  function handleDeletePlayer(player) {
    // B11: sin pregunta; se borra cuando se acaba la cuenta del aviso.
    const teamId = selectedTeamId
    const team = teams.find(t => t.id === teamId)
    const index = (team?.Player || []).findIndex(p => p.id === player.id)
    const setRoster = fn => setTeams(prev => prev.map(t => (t.id === teamId ? { ...t, Player: fn(t.Player || []) } : t)))
    undo.remove({
      title: 'Jugador eliminado',
      detail: [player.name, team?.name].filter(Boolean).join(' · '),
      doneTitle: `Listo, ${player.name} está de vuelta`,
      doneDetail: 'Con su número, posición y estadísticas',
      hide: () => setRoster(list => list.filter(p => p.id !== player.id)),
      restore: () => setRoster(list => reinsert(list, player, index)),
      commit: () => deletePlayer(player.id),
      failMessage: 'No se pudo eliminar el jugador'
    })
    return true
  }

  const loading = membershipLoading || loadingTeams

  const players = sortPlayersByNumber(selectedTeam?.Player || [])
  const selectedPlayer = players.find(p => p.id === selectedPlayerId) || null

  return (
    <div className="app-layout">
      <main className="coach-team-manager-container">
        {loading ? (
          <p className="empty-state">Cargando...</p>
        ) : teams.length === 0 ? (
          <>
            <AdminPageHeader eyebrow={league?.name} title="Mi equipo" />
            <p className="empty-state">
              Aún no tienes ningún equipo asignado. Pide a un administrador de {league?.name} que te asigne uno.
            </p>
          </>
        ) : (
          <>
            {teams.length > 1 && (
              <div className="coach-team-switcher" role="group" aria-label="Tus equipos">
                {teams.map(team => (
                  <button
                    key={team.id}
                    type="button"
                    className={`fs-pill ${team.id === selectedTeamId ? 'active' : ''}`}
                    aria-pressed={team.id === selectedTeamId}
                    onClick={() => { setSelectedTeamId(team.id); setSelectedPlayerId(null) }}
                  >
                    {team.name}
                    {team.category?.type && <span className="coach-team-tab-category">{CATEGORY_LABELS[team.category.type] || team.category.type}</span>}
                  </button>
                ))}
              </div>
            )}

            {selectedTeam && (
              <div style={coachHeroStyle(selectedTeam)}>
                <section key={selectedTeam.id} className="ct-hero">
                  <div className="ct-hero-text">
                    <span className="ct-hero-eyebrow">
                      Coach{selectedTeam.category?.type ? ` · ${CATEGORY_LABELS[selectedTeam.category.type] || selectedTeam.category.type}` : ''}
                    </span>
                    <h1 className="ct-hero-name">{selectedTeam.name}</h1>
                    <button type="button" className="ct-hero-edit" onClick={() => setShowTeamModal(true)}>Editar equipo</button>
                  </div>
                  <div className="ct-hero-stats">
                    <div><b>{summary?.record}</b><span>récord</span></div>
                    <div><b>{summary?.place}</b><span>en la tabla</span></div>
                    <div><b>{players.filter(p => p.active).length}</b><span>en roster</span></div>
                  </div>
                </section>

                <div className="adm-split">
                  <section className="adm-main">
                    <SectionHeader title="Roster" action={<span className="ct-hint">Toca un número para ver sus opciones</span>} />
                    <div className="ct-grid">
                      {players.map((player, i) => (
                        <button
                          key={player.id}
                          type="button"
                          className={`ct-de ${player.id === selectedPlayerId ? 'is-on' : ''} ${player.active ? '' : 'is-inactive'}`}
                          style={{ '--i': Math.min(i, 20) } as CSSProperties}
                          aria-pressed={player.id === selectedPlayerId}
                          onClick={() => setSelectedPlayerId(player.id)}
                        >
                          <span className={`ct-num ${hasNumber(player) ? '' : 'is-none'}`}>{hasNumber(player) ? player.number : '00'}</span>
                          <b>{player.name}</b>
                          <span>{[player.position, !player.active && 'Inactivo', !hasNumber(player) && 'Falta número'].filter(Boolean).join(' · ') || ' '}</span>
                        </button>
                      ))}
                      <button type="button" className="ct-de is-add" onClick={() => { setEditingPlayer(null); setShowPlayerModal(true) }}>
                        <span className="ct-num">+</span>
                        <b>Agregar jugador</b>
                        <span>Alta en el roster</span>
                      </button>
                    </div>
                  </section>

                  <aside className="adm-side">
                    <SectionHeader as="h3" title={selectedPlayer ? (hasNumber(selectedPlayer) ? `#${selectedPlayer.number} · ${selectedPlayer.name}` : selectedPlayer.name) : 'Jugador'} />
                    {selectedPlayer ? (
                      <div key={selectedPlayer.id} className="ct-player">
                        <p className="ct-player-meta">
                          {[selectedPlayer.position || 'Sin posición', selectedPlayer.active ? 'Activo' : 'Inactivo'].join(' · ')}
                        </p>
                        <Button variant="accent" block onClick={() => { setEditingPlayer(selectedPlayer); setShowPlayerModal(true) }}>Editar jugador</Button>
                        <div className="ct-player-actions">
                          <Button variant="ghost" size="sm" onClick={() => handleToggleActive(selectedPlayer)}>
                            {selectedPlayer.active ? 'Desactivar' : 'Activar'}
                          </Button>
                          <Button variant="ghost" size="sm" className="ct-danger" onClick={() => { if (handleDeletePlayer(selectedPlayer)) setSelectedPlayerId(null) }}>
                            Eliminar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="ct-hint">Elige un número del roster para editarlo, desactivarlo o eliminarlo.</p>
                    )}

                    <SectionHeader as="h3" title="Próximo partido" className="ct-next-head" />
                    {summary?.next
                      ? <ScoreLine match={summary.next} size="sm" />
                      : <p className="ct-hint">Sin partidos programados.</p>}
                  </aside>
                </div>

                {hasAnyRule(normalizeRules(league?.eligibility)) && selectedTeam.category_id && (
                  <section className="ct-elig">
                    <SectionHeader title="¿Quién puede jugar los playoffs?" />
                    <EligibilityPanel key={selectedTeam.id} categoryId={selectedTeam.category_id} rules={league?.eligibility} onlyTeamIds={[selectedTeam.id]} />
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {showTeamModal && selectedTeam && (
        <TeamFormModal
          categoryId={selectedTeam.category_id}
          team={selectedTeam}
          onClose={() => setShowTeamModal(false)}
          onSaved={handleTeamSaved}
        />
      )}

      {showPlayerModal && selectedTeam && (
        <PlayerFormModal
          teamId={selectedTeam.id}
          player={editingPlayer}
          onClose={() => setShowPlayerModal(false)}
          onSaved={handlePlayerSaved}
        />
      )}
    </div>
  )
}

export default CoachTeamManager
