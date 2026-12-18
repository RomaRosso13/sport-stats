import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'

import { useLeague } from '../../context/LeagueContext'
import { useCategory } from '../../context/CategoryContext'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { useUndo } from '../../context/UndoContext'
import { reinsert } from '../../utils/undoQueue'

import CategorySwitcher from '../../components/filters/CategorySwitcher'
import TeamManagerCard from '../../components/Admin/TeamManagerCard'
import TeamFormModal from '../../components/Admin/TeamFormModal'
import PlayerFormModal from '../../components/Admin/PlayerFormModal'
import PlayerRosterManager from '../../components/Admin/PlayerRosterManager'
import FranchiseRosterManager from '../../components/Admin/FranchiseRosterManager'
import FranchiseMergeModal from '../../components/Admin/FranchiseMergeModal'
import AddFranchiseCategoryModal from '../../components/Admin/AddFranchiseCategoryModal'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import RowMenu from '../../components/Admin/RowMenu'
import { Button, Modal, Segmented } from '../../components/ui'
import EligibilityPanel from '../../components/Admin/EligibilityPanel'
import TeamImportModal from '../../components/Admin/TeamImportModal'
import { hasAnyRule, normalizeRules } from '../../utils/eligibility'
import { isTooLightForPaper, isValidHex } from '../../utils/colorMath'

import {
  getTeamsByCategoryId,
  getTeamsByCategoryIds,
  getTeamsByFranchiseIds,
  deleteTeam,
  setTeamActive,
  setTeamDivision,
  setTeamPaid
} from '../../services/team.service.js'
import { getPlayersByTeamIds, setPlayerActive, deletePlayer } from '../../services/player.service.js'
import { getCoachAssignmentsByLeagueId } from '../../services/league_user.service.js'
import { getActiveDivisionsByCategoryId } from '../../services/division.service.js'

import './TeamManager.css'

function TeamManager() {
  const { league } = useLeague()
  const { categories, category, setCategory } = useCategory()
  const confirm = useConfirm()
  const toast = useToast()
  const undo = useUndo()

  const [teams, setTeams] = useState([])
  const [loadingTeams, setLoadingTeams] = useState(true)
  const [selectedTeamId, setSelectedTeamId] = useState(null)
  const [coachesByTeamId, setCoachesByTeamId] = useState({})
  const [divisions, setDivisions] = useState([])

  // { [franchiseId]: [{ id, category_id }] } — todos los Team de la
  // franquicia (en cualquier categoría), para pintar los chips en la
  // tarjeta y saber a qué categorías les falta roster.
  const [franchiseTeamsByFranchiseId, setFranchiseTeamsByFranchiseId] = useState({})

  // Roster unificado del equipo seleccionado, cuando es una franquicia con
  // más de una categoría enlazada.
  const [franchisePlayers, setFranchisePlayers] = useState([])
  const [loadingFranchiseRoster, setLoadingFranchiseRoster] = useState(false)

  const [onlyUnpaid, setOnlyUnpaid] = useState(false)
  const [mergeMode, setMergeMode] = useState(false)
  const [mergeSelection, setMergeSelection] = useState([])
  const [allTeams, setAllTeams] = useState([])
  const [showMergeModal, setShowMergeModal] = useState(false)
  const [showEligibility, setShowEligibility] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const hasEligibility = hasAnyRule(normalizeRules(league?.eligibility))
  const [showAddCatModal, setShowAddCatModal] = useState(false)

  const [editingTeam, setEditingTeam] = useState(null)
  const [showTeamModal, setShowTeamModal] = useState(false)

  const [editingPlayer, setEditingPlayer] = useState(null)
  const [showPlayerModal, setShowPlayerModal] = useState(false)

  useEffect(() => {
    if (!category) return
    loadTeams()
    setSelectedTeamId(null)
  }, [category?.id])

  async function loadTeams() {
    try {
      setLoadingTeams(true)
      const teamsData = await getTeamsByCategoryId(category.id)
      setTeams(teamsData || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingTeams(false)
    }
  }

  useEffect(() => {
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

  // Mapa de franquicias visibles en esta categoría → todos sus Team (en
  // cualquier categoría), para los chips de la tarjeta.
  useEffect(() => {
    const franchiseIds = [...new Set(teams.map(t => t.franchise_id).filter(Boolean))]
    if (franchiseIds.length === 0) {
      setFranchiseTeamsByFranchiseId({})
      return
    }

    getTeamsByFranchiseIds(franchiseIds)
      .then(rows => {
        const map = {}
        ;(rows || []).forEach(row => {
          (map[row.franchise_id] ||= []).push(row)
        })
        setFranchiseTeamsByFranchiseId(map)
      })
      .catch(err => console.error(err))
  }, [teams])

  const selectedTeam = teams.find(t => t.id === selectedTeamId)
  const selectedFranchiseTeams = selectedTeam?.franchise_id
    ? (franchiseTeamsByFranchiseId[selectedTeam.franchise_id] || [])
    : []
  const isFranchiseSelected = selectedFranchiseTeams.length > 1

  // Roster compartido del equipo seleccionado, solo cuando de verdad tiene
  // más de una categoría enlazada — si no, el roster normal de siempre basta.
  useEffect(() => {
    if (!isFranchiseSelected) {
      setFranchisePlayers([])
      return
    }

    const teamIds = selectedFranchiseTeams.map(t => t.id)

    setLoadingFranchiseRoster(true)
    getPlayersByTeamIds(teamIds)
      .then(data => setFranchisePlayers(data || []))
      .catch(err => console.error(err))
      .finally(() => setLoadingFranchiseRoster(false))
  }, [selectedTeam?.franchise_id, selectedFranchiseTeams.length])

  function categoryTypeById(categoryId) {
    return categories.find(c => c.id === categoryId)?.type
  }

  async function reloadAfterFranchiseChange() {
    await loadTeams()
  }

  function handleTeamSaved(savedTeamOrFranchise) {
    if (savedTeamOrFranchise?.franchise) {
      // Se creó una franquicia: puede incluir Team de otras categorías que
      // no se ven aquí — recargamos la categoría activa para traer el suyo.
      reloadAfterFranchiseChange().then(() => {
        const ownTeam = savedTeamOrFranchise.teams.find(t => t.category_id === category.id)
        if (ownTeam) setSelectedTeamId(ownTeam.id)
      })
      return
    }

    setTeams(prev => {
      const exists = prev.some(t => t.id === savedTeamOrFranchise.id)
      if (exists) {
        return prev.map(t => t.id === savedTeamOrFranchise.id ? { ...t, ...savedTeamOrFranchise } : t)
      }
      return [...prev, { ...savedTeamOrFranchise, Player: [] }]
    })
    setSelectedTeamId(savedTeamOrFranchise.id)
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

  async function handleDeleteTeam(team) {
    const ok = await confirm({
      message: `¿Eliminar el equipo "${team.name}"? También se borrarán todos sus partidos, jugadores, estadísticas y asistencia (incluyendo lo que afecte a los equipos rivales de esos partidos). Tendrás 10 segundos para deshacerlo.`,
      confirmLabel: 'Eliminar',
      danger: true,
      hold: true,
      eyebrow: 'Equipos',
      title: `¿Eliminar ${team.name}?`
    })
    if (!ok) return

    // B11: se borra hasta que se acaba la cuenta; Deshacer solo lo regresa.
    const index = teams.findIndex(t => t.id === team.id)
    const count = (team.Player || []).length
    undo.remove({
      title: `${team.name} eliminado`,
      detail: count ? `Con sus ${count} jugador${count === 1 ? '' : 'es'}` : undefined,
      seconds: 10,
      doneTitle: `Listo, ${team.name} está de vuelta`,
      hide: () => {
        setTeams(prev => prev.filter(t => t.id !== team.id))
        setSelectedTeamId(prev => (prev === team.id ? null : prev))
      },
      restore: () => setTeams(prev => reinsert(prev, team, index)),
      commit: () => deleteTeam(team.id),
      failMessage: 'No se pudo eliminar el equipo'
    })
  }

  async function handleToggleTeamActive(team) {
    try {
      const updated = await setTeamActive(team.id, !team.active)
      setTeams(prev => prev.map(t => t.id === updated.id ? { ...t, ...updated } : t))
    } catch (err) {
      console.error(err)
      toast.error('No se pudo actualizar el estado del equipo')
    }
  }

  // Mejoras · B10 — Pagado / Pendiente.
  async function handleSetPaid(team, paid) {
    if (!!team.paid === paid) return
    setTeams(prev => prev.map(t => t.id === team.id ? { ...t, paid } : t))
    try {
      await setTeamPaid(team.id, paid)
    } catch (err) {
      console.error(err)
      setTeams(prev => prev.map(t => t.id === team.id ? { ...t, paid: team.paid } : t))
      toast.error(err.message || 'No se pudo guardar el pago')
    }
  }

  async function handleSetDivision(team, divisionId) {
    try {
      const updated = await setTeamDivision(team.id, divisionId)
      setTeams(prev => prev.map(t => t.id === updated.id ? { ...t, ...updated } : t))
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo actualizar la división del equipo')
    }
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
  }

  // ---- Fusionar equipos ----
  async function handleEnterMergeMode() {
    try {
      const data = await getTeamsByCategoryIds(categories.map(c => c.id))
      setAllTeams(data || [])
      setMergeMode(true)
      setMergeSelection([])
      setSelectedTeamId(null)
    } catch (err) {
      console.error(err)
      toast.error('No se pudieron cargar los equipos')
    }
  }

  function handleCancelMerge() {
    setMergeMode(false)
    setMergeSelection([])
  }

  function handleToggleMergeSelect(team) {
    setMergeSelection(prev => prev.includes(team.id) ? prev.filter(id => id !== team.id) : [...prev, team.id])
  }

  async function handleMergeDone() {
    setShowMergeModal(false)
    setMergeMode(false)
    setMergeSelection([])
    await reloadAfterFranchiseChange()
    toast.success('Franquicia creada')
  }

  const mergeTeams = allTeams.filter(t => mergeSelection.includes(t.id))
  const canAddCategory = !!selectedTeam && categories.length > (selectedTeam.franchise_id ? selectedFranchiseTeams.length : 1)

  const selectedColor = selectedTeam && isValidHex(selectedTeam.primary_color)
    ? (isTooLightForPaper(selectedTeam.primary_color) ? 'var(--ink)' : selectedTeam.primary_color)
    : 'var(--ink)'

  return (
    <div className="app-layout">
      <main className="team-manager-container">
        <AdminPageHeader
          eyebrow={`${category?.type || 'Categoría'} · ${teams.length} equipo${teams.length === 1 ? '' : 's'}`}
          title="Equipos y rosters"
          actions={mergeMode ? (
            <>
              <Button variant="ghost" onClick={handleCancelMerge}>Cancelar</Button>
              <Button
                variant="accent"
                disabled={mergeSelection.length < 2}
                onClick={() => {
                  const picked = allTeams.filter(t => mergeSelection.includes(t.id))
                  const categoryIds = picked.map(t => t.category_id)
                  const hasDuplicateCategory = new Set(categoryIds).size !== categoryIds.length
                  if (hasDuplicateCategory) {
                    toast.error('Dos de los equipos que elegiste son de la misma categoría — una franquicia necesita un equipo por categoría distinta')
                    return
                  }
                  setShowMergeModal(true)
                }}
              >
                Unir seleccionados ({mergeSelection.length})
              </Button>
            </>
          ) : (
            <>
              {hasEligibility && <Button variant="ghost" onClick={() => setShowEligibility(true)} disabled={!category}>Elegibilidad</Button>}
              <Button variant="ghost" onClick={() => setShowImport(true)} disabled={!category}>Importar desde Excel</Button>
              <Button variant="ghost" onClick={handleEnterMergeMode}>Unir franquicias</Button>
              <Button variant="accent" onClick={() => { setEditingTeam(null); setShowTeamModal(true) }} disabled={!category}>+ Equipo</Button>
            </>
          )}
        />

        <CategorySwitcher categories={categories} active={category} onChange={setCategory} label="Editando categoría"/>

        {mergeMode && <p className="tm-merge-hint">Toca 2 o más equipos de categorías distintas para unirlos en una franquicia.</p>}

        <div className="tm-layout">
        {(() => {
          const unpaidCount = teams.filter(t => !t.paid && t.active !== false).length
          const visibleTeams = mergeMode ? allTeams : onlyUnpaid ? teams.filter(t => !t.paid && t.active !== false) : teams
          if (!loadingTeams && teams.length === 0 && !mergeMode) {
            return <p className="empty-state">Esta categoría aún no tiene equipos</p>
          }
          return (
            <nav className="tm-lanes" aria-label="Equipos">
              {!mergeMode && teams.length > 0 && (
                <label className="tm-paid-filter">
                  <input type="checkbox" checked={onlyUnpaid} onChange={e => setOnlyUnpaid(e.target.checked)} />
                  <span>Solo pendientes de pago <b>{unpaidCount}</b></span>
                </label>
              )}
              {onlyUnpaid && !mergeMode && visibleTeams.length === 0 && <p className="tm-paid-empty">Todos los equipos de esta categoría ya pagaron.</p>}
              {visibleTeams.map((team, index) => (
                <TeamManagerCard
                  key={team.id}
                  team={team}
                  index={index}
                  isSelected={selectedTeamId === team.id}
                  onSelect={t => setSelectedTeamId(t.id)}
                  franchiseCategories={[...new Set((franchiseTeamsByFranchiseId[team.franchise_id] || []).map(ft => ft.category_id))]
                    .map(categoryId => ({ type: categoryTypeById(categoryId) }))
                    .filter(c => c.type)}
                  activeCategoryType={category?.type}
                  showPayment={!mergeMode}
                  mergeMode={mergeMode}
                  mergeSelected={mergeSelection.includes(team.id)}
                  onToggleMergeSelect={handleToggleMergeSelect}
                />
              ))}
            </nav>
          )
        })()}

        <section className="tm-panel" style={{ '--team-c': selectedColor } as CSSProperties}>
        {!mergeMode && !selectedTeam && teams.length > 0 && (
          <p className="tm-panel-empty">Elige un equipo para ver y editar su roster.</p>
        )}

        {!mergeMode && selectedTeam && (() => {
          const coach = coachesByTeamId[selectedTeam.id]
          return (
            <div key={selectedTeam.id} className="tm-head">
              <div className="tm-head-text">
                <span className="fs-eyebrow">
                  {category?.type}{coach ? ` · Coach ${coach.name || coach.email}` : ' · Sin coach asignado'}
                  {selectedTeam.active === false && ' · Inactivo'}
                </span>
                <h2 className="tm-head-name">{selectedTeam.name}</h2>
              </div>
              <div className="tm-head-actions">
                {divisions.length > 0 && (
                  <select
                    className="tm-division"
                    aria-label={`División de ${selectedTeam.name}`}
                    value={selectedTeam.division_id ?? ''}
                    onChange={e => handleSetDivision(selectedTeam, e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">Sin división</option>
                    {divisions.map(division => <option key={division.id} value={division.id}>{division.name}</option>)}
                  </select>
                )}
                <Segmented
                  label={`Pago de ${selectedTeam.name}`}
                  value={selectedTeam.paid ? 'pagado' : 'pendiente'}
                  onChange={v => handleSetPaid(selectedTeam, v === 'pagado')}
                  options={[{ value: 'pendiente', label: 'Pago pendiente' }, { value: 'pagado', label: 'Pagado' }]}
                  className="tm-paid"
                />
                <Button variant="ghost" size="sm" onClick={() => { setEditingTeam(selectedTeam); setShowTeamModal(true) }}>Editar equipo</Button>
                <RowMenu
                  label={`Más opciones de ${selectedTeam.name}`}
                  items={[
                    { label: selectedTeam.active === false ? 'Activar equipo' : 'Desactivar equipo', onSelect: () => handleToggleTeamActive(selectedTeam) },
                    { label: 'Eliminar equipo', danger: true, onSelect: () => handleDeleteTeam(selectedTeam) }
                  ]}
                />
              </div>
            </div>
          )
        })()}

        {!mergeMode && selectedTeam && (
          isFranchiseSelected ? (
            <FranchiseRosterManager
              franchiseTeams={selectedFranchiseTeams}
              categories={categories}
              players={franchisePlayers}
              loading={loadingFranchiseRoster}
              onPlayersChanged={setFranchisePlayers}
              onAddCategory={canAddCategory ? () => setShowAddCatModal(true) : undefined}
            />
          ) : (
            <PlayerRosterManager
              team={selectedTeam}
              onAddPlayer={() => { setEditingPlayer(null); setShowPlayerModal(true) }}
              onEditPlayer={p => { setEditingPlayer(p); setShowPlayerModal(true) }}
              onToggleActive={handleToggleActive}
              onDeletePlayer={handleDeletePlayer}
              onAddCategory={canAddCategory ? () => setShowAddCatModal(true) : undefined}
            />
          )
        )}
        </section>
        </div>
        {showImport && category && (
          <TeamImportModal
            categoryId={category.id}
            categoryLabel={category.type}
            onClose={() => setShowImport(false)}
            onImported={() => { loadTeams() }}
          />
        )}

        {showEligibility && category && (
          <Modal
            onClose={() => setShowEligibility(false)}
            eyebrow={`Equipos · ${category.type}`}
            title="¿Quién puede jugar los playoffs?"
            size="xl"
          >
            <EligibilityPanel categoryId={category.id} rules={league?.eligibility} canPardon />
          </Modal>
        )}
      </main>

      {showTeamModal && (
        <TeamFormModal
          categoryId={category?.id}
          categories={categories}
          leagueId={league?.id}
          team={editingTeam}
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

      {showMergeModal && (
        <FranchiseMergeModal
          leagueId={league?.id}
          teams={mergeTeams}
          categories={categories}
          onClose={() => setShowMergeModal(false)}
          onMerged={handleMergeDone}
        />
      )}

      {showAddCatModal && selectedTeam && (
        <AddFranchiseCategoryModal
          team={selectedTeam}
          leagueId={league?.id}
          franchiseTeams={selectedFranchiseTeams.length ? selectedFranchiseTeams : [{ id: selectedTeam.id, category_id: selectedTeam.category_id }]}
          categories={categories}
          onClose={() => setShowAddCatModal(false)}
          onAdded={async () => {
            setShowAddCatModal(false)
            await reloadAfterFranchiseChange()
            toast.success('Categoría agregada')
          }}
        />
      )}
    </div>
  )
}

export default TeamManager
