import { useEffect, useState } from 'react'

import { useCategory } from '../../context/CategoryContext'
import { useLeague } from '../../context/LeagueContext'
import { useUndo } from '../../context/UndoContext'
import { changeSummary, reinsert } from '../../utils/undoQueue'
import { useToast } from '../../context/ToastContext'

import { getTeamsByCategoryIds } from '../../services/team.service.js'
import { getBranchByLeagueId } from '../../services/branch.service.js'
import { getFieldByBranchId } from '../../services/field.service.js'
import { getMatchDaysByCategoryIds } from '../../services/matchday.service.js'
import { getMatchesByMatchDayIds, updateMatchDetails, deleteMatch } from '../../services/match.service.js'

import { STAGE_OPTIONS, STAGE_LABELS } from '../../utils/matchStages'
import { suggestPairings, hasCrossDivisionHistory, lateness, orderForSlots, seasonHistory } from '../../utils/suggestPairings'

import type { CSSProperties } from 'react'
import TeamSelect from './TeamSelect'
import RowMenu from './RowMenu'
import MatchIncidentDialog from './MatchIncidentDialog'
import type { IncidentMatch, IncidentTab } from './MatchIncidentDialog'
import { Button, Field, PillGroup, SectionHeader, Toggle } from '../ui'
import { isTooLightForPaper, isValidHex } from '../../utils/colorMath'

import './MatchdayMatchesEditor.css'

const CATEGORY_LABELS = {
  Mixto: 'Mixto',
  Femenil: 'Femenil',
  Varonil: 'Varonil'
}

// Rediseño 2027 · Crear jornada (maqueta "AdminCrearJornada"):
// arriba la programación (categoría, sede, primer partido y duración);
// a la izquierda los partidos armados, cada uno con hora y cancha que se
// asignan solas y se pueden corregir; a la derecha los equipos disponibles
// (toca dos para crear un cruce) y la revisión: equipos sin rival, choques
// de horario y cruces que ya se jugaron.

const SLOT_OPTIONS = [
  { value: '45', label: '45 min' },
  { value: '60', label: '60 min' },
  { value: '75', label: '75 min' },
  { value: '90', label: '90 min' },
  { value: '120', label: '120 min' }
]

function toMinutes(time) {
  const [h, m] = String(time || '0:0').split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function fromMinutes(total) {
  const h = Math.floor(total / 60) % 24
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function teamColor(team) {
  if (!isValidHex(team?.primary_color)) return 'var(--ink)'
  return isTooLightForPaper(team.primary_color) ? 'var(--ink)' : team.primary_color
}

const pairKey = (a, b) => [String(a), String(b)].sort().join('|')

function MatchdayMatchesEditor({ matchday, matches, setMatches, reloadToken }) {
  const { league } = useLeague()
  const { categories } = useCategory()
  const undo = useUndo()
  const toast = useToast()

  const [teams, setTeams] = useState([])
  const [branches, setBranches] = useState([])
  const [fields, setFields] = useState([])
  const [categoryMatches, setCategoryMatches] = useState([])

  const [loadingData, setLoadingData] = useState(false)
  const [loadingFields, setLoadingFields] = useState(false)

  const [formError, setFormError] = useState('')

  const [draftMatch, setDraftMatch] = useState({
    categoryId: '',
    homeTeamId: '',
    awayTeamId: '',
    branchId: '',
    field: '',
    time: '',
    type: 'Regular'
  })

  const [firstTime, setFirstTime] = useState('09:00')
  const [slotMinutes, setSlotMinutes] = useState('60')
  const [pick, setPick] = useState('')
  // Mejoras · B2 — null = automático (según si ya hubo cruces entre divisiones).
  const [divisionOnly, setDivisionOnly] = useState<boolean | null>(null)

  const [editingMatchId, setEditingMatchId] = useState(null)
  const [savingEdit, setSavingEdit] = useState(false)
  // Mejoras · B3 — posponer / reprogramar / forfeit de un partido guardado.
  const [incident, setIncident] = useState<{ match: IncidentMatch; tab: IncidentTab } | null>(null)
  const [localReload, setLocalReload] = useState(0)

  /* =========================
     CARGAR EQUIPOS, SEDES Y HISTORIAL DE PARTIDOS
     (de TODAS las categorías activas, ya que una jornada es compartida)
     ========================= */
  useEffect(() => {
    if (!categories || categories.length === 0 || !league) return

    async function loadFormData() {
      try {
        setLoadingData(true)

        const categoryIds = categories.map(cat => cat.id)

        const [teamsData, branchData, matchdaysData] = await Promise.all([
          getTeamsByCategoryIds(categoryIds),
          getBranchByLeagueId(league.id),
          getMatchDaysByCategoryIds(categoryIds)
        ])

        setTeams(teamsData || [])
        setBranches(branchData || [])

        const matchdayCategoryById = new Map()
        ;(matchdaysData || []).forEach(md => matchdayCategoryById.set(md.id, md.category_id))

        const matchdayIds = (matchdaysData || []).map(md => md.id)
        const matchesData = matchdayIds.length
          ? await getMatchesByMatchDayIds(matchdayIds)
          : []

        setCategoryMatches(
          (matchesData || []).map(m => ({ ...m, category_id: matchdayCategoryById.get(m.matchday_id) }))
        )
      } catch (err) {
        console.error('Error cargando datos del formulario', err)
      } finally {
        setLoadingData(false)
      }
    }

    loadFormData()
  }, [categories, league?.id, reloadToken, localReload])

  // Equipos disponibles para la categoría elegida en el partido que se está armando
  // — un equipo desactivado ya no es elegible para partidos nuevos.
  const categoryTeams = teams.filter(t => t.active !== false && String(t.category_id) === String(draftMatch.categoryId))

  // Partidos ya guardados de ESTA jornada (cualquier categoría) que aún no
  // terminan, para poder corregirlos si hubo un error al crearlos.
  const currentJornadaMatchdayIds = matchday?.matchdaysByCategory
    ? Object.keys(matchday.matchdaysByCategory).map(catId => matchday.matchdaysByCategory[catId].id)
    : []

  const existingMatches = categoryMatches.filter(m =>
    currentJornadaMatchdayIds.includes(m.matchday_id) && m.status !== 'Terminado'
  )
  // Mejoras · B3: los pospuestos o reprogramados a otra fecha no ocupan cancha esta noche.
  const nightDate = (matchday?.date || '').slice(0, 10)
  const occupyingMatches = existingMatches.filter(m =>
    m.status !== 'Pospuesto' && (!m.date || !nightDate || String(m.date).slice(0, 10) === nightDate)
  )

  // Equipos ya usados en esta jornada (guardados + armados), por categoría.
  const usedTeamIds = new Set<string>()
  existingMatches.forEach(m => { usedTeamIds.add(String(m.local_team_id)); usedTeamIds.add(String(m.visit_team_id)) })
  matches.forEach(m => { usedTeamIds.add(String(m.homeTeamId)); usedTeamIds.add(String(m.awayTeamId)) })

  // Partidos de otras jornadas de una categoría (historial para sugerir).
  const pastFor = categoryId => categoryMatches
    .filter(m => String(m.category_id) === String(categoryId) && !currentJornadaMatchdayIds.includes(m.matchday_id))
    .map(m => ({ matchdayId: String(m.matchday_id), date: m.date, hour: m.hour, home: String(m.local_team_id), away: String(m.visit_team_id) }))

  // Cruces que ya se jugaron (otras jornadas) en la categoría elegida.
  const playedPairs = new Set(pastFor(draftMatch.categoryId).map(m => pairKey(m.home, m.away)))

  const activeTeamsOf = categoryId => teams.filter(t => t.active !== false && String(t.category_id) === String(categoryId))
  const asPairTeams = list => list.map(t => ({ id: String(t.id), division: t.division_id ?? null }))
  const hasDivisions = categoryTeams.some(t => t.division_id)
  // Por defecto: solo dentro de la división, salvo que ya se hayan jugado cruces entre divisiones.
  const divisionOnlyFor = categoryId => {
    if (divisionOnly !== null) return divisionOnly
    return !hasCrossDivisionHistory(asPairTeams(activeTeamsOf(categoryId)), pastFor(categoryId))
  }
  const currentHistory = seasonHistory(categoryTeams.map(t => String(t.id)), pastFor(draftMatch.categoryId))

  /* =========================
     AUTO–SELECCIONAR CATEGORÍA (la primera)
     ========================= */
  useEffect(() => {
    if (!categories?.length) return
    setDraftMatch(prev => (prev.categoryId ? prev : { ...prev, categoryId: String(categories[0].id) }))
  }, [categories])

  /* =========================
     AUTO–SELECCIONAR SEDE (solo si no hay)
     ========================= */
  useEffect(() => {
    if (!branches.length) return

    setDraftMatch(prev => {
      if (prev.branchId) return prev
      return {
        ...prev,
        branchId: branches[0].id
      }
    })
  }, [branches])

  /* =========================
     CARGAR CAMPOS POR SEDE
     ========================= */
  useEffect(() => {
    if (!draftMatch.branchId) {
      setFields([])
      return
    }

    let isMounted = true

    async function loadFields() {
      try {
        setLoadingFields(true)

        const fieldData = await getFieldByBranchId(draftMatch.branchId)
        const fieldsArray = fieldData || []

        if (!isMounted) return

        setFields(fieldsArray)

        setDraftMatch(prev => {
          if (prev.field) return prev
          return {
            ...prev,
            field: fieldsArray.length > 0 ? fieldsArray[0].id : ''
          }
        })
      } catch (err) {
        console.error('Error cargando campos', err)
      } finally {
        if (isMounted) setLoadingFields(false)
      }
    }

    loadFields()

    return () => {
      isMounted = false
    }
  }, [draftMatch.branchId])

  /* =========================
     RESET AL CAMBIAR JORNADA
     (SIN PERDER CONTEXTO)
     ========================= */
  useEffect(() => {
    if (!matchday) return

    setMatches([])
    setFormError('')
    setEditingMatchId(null)

    setDraftMatch(prev => ({
      ...prev,
    }))
  }, [matchday?.id])

  const handleRemoveMatch = (id) => {
    setMatches(prev => prev.filter(m => m.id !== id))
  }

  // Categoría a la que pertenece un matchday_id ya existente, según el mapa
  // de la jornada seleccionada (cada categoría tiene su propio renglón).
  function categoryIdForMatchday(matchdayId) {
    if (!matchday?.matchdaysByCategory) return ''
    const catId = Object.keys(matchday.matchdaysByCategory)
      .find(key => matchday.matchdaysByCategory[key].id === matchdayId)
    return catId || ''
  }

  function handleEditExisting(match) {
    setFormError('')
    setEditingMatchId(match.id)
    setDraftMatch({
      categoryId: categoryIdForMatchday(match.matchday_id),
      homeTeamId: match.local_team_id,
      awayTeamId: match.visit_team_id,
      branchId: match.branch_id,
      field: match.field_id,
      time: (match.hour || '').slice(0, 5),
      type: match.type || 'Regular'
    })
  }

  function handleCancelEdit() {
    setEditingMatchId(null)
    setFormError('')
    setDraftMatch(prev => ({
      ...prev,
      categoryId: '',
      homeTeamId: '',
      awayTeamId: '',
      time: ''
    }))
  }

  async function handleUpdateMatch() {
    setFormError('')

    if (!draftMatch.categoryId) {
      setFormError('Selecciona la categoría del partido')
      return
    }

    if (!draftMatch.homeTeamId || !draftMatch.awayTeamId) {
      setFormError('Selecciona el equipo local y el visitante')
      return
    }

    if (String(draftMatch.homeTeamId) === String(draftMatch.awayTeamId)) {
      setFormError('El equipo local y el visitante deben ser diferentes')
      return
    }

    if (!draftMatch.branchId || !draftMatch.field) {
      setFormError('Selecciona la sede y la cancha')
      return
    }

    if (!draftMatch.time) {
      setFormError('Selecciona la hora del partido')
      return
    }

    const matchdayForCategory = matchday?.matchdaysByCategory?.[draftMatch.categoryId]
    if (!matchdayForCategory) {
      setFormError('Esta categoría no tiene una jornada creada para esta fecha')
      return
    }

    try {
      setSavingEdit(true)

      const updated = await updateMatchDetails(editingMatchId, {
        homeTeamId: draftMatch.homeTeamId,
        awayTeamId: draftMatch.awayTeamId,
        branchId: draftMatch.branchId,
        field: draftMatch.field,
        time: draftMatch.time,
        type: draftMatch.type,
        matchdayId: matchdayForCategory.id
      })

      setCategoryMatches(prev => prev.map(m =>
        m.id === updated.id ? { ...updated, category_id: Number(draftMatch.categoryId) } : m
      ))

      // B11: Deshacer vuelve a guardar los datos de antes.
      const before = categoryMatches.find(m => m.id === updated.id)
      if (before) {
        const teamsLabel = (m) => `${m.local_team?.name || '?'} vs ${m.visit_team?.name || '?'}`
        undo.done({
          title: 'Partido actualizado',
          icon: 'edit',
          detail: changeSummary([
            ['Hora', String(before.hour || '').slice(0, 5), String(updated.hour || '').slice(0, 5)],
            ['Equipos', teamsLabel(before), teamsLabel(updated)],
            ['Cancha', before.field?.name ?? before.field_id, updated.field?.name ?? updated.field_id],
            ['Sede', before.branch?.name ?? before.branch_id, updated.branch?.name ?? updated.branch_id],
            ['Fase', before.type, updated.type]
          ]) || teamsLabel(updated),
          doneTitle: 'Listo, el partido quedó como estaba',
          revert: async () => {
            const restored = await updateMatchDetails(before.id, {
              homeTeamId: before.local_team_id,
              awayTeamId: before.visit_team_id,
              branchId: before.branch_id,
              field: before.field_id,
              time: before.hour,
              type: before.type,
              matchdayId: before.matchday_id
            })
            setCategoryMatches(prev => prev.map(m => (m.id === restored.id ? { ...restored, category_id: before.category_id } : m)))
          }
        })
      }

      handleCancelEdit()
    } catch (err) {
      console.error('Error actualizando el partido', err)
      setFormError('No se pudo guardar el partido')
    } finally {
      setSavingEdit(false)
    }
  }

  function handleDeleteExisting(match) {
    // B11: sin pregunta; se borra cuando se acaba la cuenta del aviso.
    const homeName = match.local_team?.name || 'Local'
    const awayName = match.visit_team?.name || 'Visitante'
    const index = categoryMatches.findIndex(m => m.id === match.id)
    undo.remove({
      title: 'Partido eliminado',
      detail: `${homeName} vs ${awayName}${match.hour ? ` · ${String(match.hour).slice(0, 5)}` : ''}`,
      doneTitle: 'Listo, el partido está de vuelta',
      hide: () => {
        setCategoryMatches(prev => prev.filter(m => m.id !== match.id))
        if (String(editingMatchId) === String(match.id)) handleCancelEdit()
      },
      restore: () => setCategoryMatches(prev => reinsert(prev, match, index)),
      commit: () => deleteMatch(match.id),
      failMessage: 'No se pudo eliminar el partido'
    })
  }

  /* =========================
     ARMAR CRUCES TOCANDO EQUIPOS
     ========================= */

  // Lugares ocupados (cancha + hora) en la sede elegida: lo ya guardado de
  // esta jornada más lo que se lleva armado.
  function occupiedSlots(drafts) {
    const taken = new Set()
    occupyingMatches
      .filter(m => String(m.branch_id) === String(draftMatch.branchId))
      .forEach(m => taken.add(`${m.field_id}|${(m.hour || '').slice(0, 5)}`))
    drafts
      .filter(m => String(m.branchId) === String(draftMatch.branchId))
      .forEach(m => taken.add(`${m.field}|${m.time}`))
    return taken
  }

  // Siguiente cancha libre: se llenan todas las canchas en un horario antes
  // de pasar al siguiente (primer partido + n × duración).
  function nextSlot(drafts) {
    if (!fields.length) return null
    const taken = occupiedSlots(drafts)
    const start = toMinutes(firstTime)
    const step = Number(slotMinutes) || 60
    for (let round = 0; round < 48; round++) {
      const time = fromMinutes(start + round * step)
      const free = fields.find(f => !taken.has(`${f.id}|${time}`))
      if (free) return { field: free.id, time }
    }
    return null
  }

  function buildMatch(homeTeamId, awayTeamId, drafts, categoryId = draftMatch.categoryId) {
    const matchdayForCategory = matchday?.matchdaysByCategory?.[categoryId]
    if (!matchdayForCategory) {
      setFormError('Esta categoría no tiene una jornada creada para esta fecha')
      return null
    }
    if (!draftMatch.branchId) {
      setFormError('Elige la sede')
      return null
    }
    const slot = nextSlot(drafts)
    if (!slot) {
      setFormError('La sede no tiene canchas: agrégalas en Sedes')
      return null
    }
    return {
      id: window.crypto.randomUUID(),
      categoryId,
      homeTeamId,
      awayTeamId,
      branchId: draftMatch.branchId,
      field: slot.field,
      time: slot.time,
      type: draftMatch.type,
      matchdayId: matchdayForCategory.id,
      date: matchday.date
    }
  }

  function handlePickTeam(teamId) {
    setFormError('')
    if (usedTeamIds.has(String(teamId))) return
    if (!pick) { setPick(String(teamId)); return }
    if (pick === String(teamId)) { setPick(''); return }
    const created = buildMatch(pick, teamId, matches)
    if (created) setMatches(prev => [...prev, created])
    setPick('')
  }

  // Mejoras · B2 — "Sugerir cruces": empareja a los equipos libres viendo toda
  // la temporada (nadie repite rival mientras le queden pendientes, descansos
  // parejos, local/visitante parejo) y reparte horarios: quien suele jugar
  // temprano pasa más tarde. `all` = todas las categorías de la noche.
  function handleSuggest(all = false) {
    setFormError('')
    const catIds = all
      ? categories.map(c => String(c.id)).filter(id => matchday?.matchdaysByCategory?.[id])
      : [String(draftMatch.categoryId)]

    const suggested = []
    catIds.forEach(categoryId => {
      const free = activeTeamsOf(categoryId).filter(t => !usedTeamIds.has(String(t.id)))
      if (free.length < 2) return
      const { pairs } = suggestPairings({ teams: asPairTeams(free), past: pastFor(categoryId), byDivision: divisionOnlyFor(categoryId) })
      pairs.forEach(p => suggested.push({ ...p, categoryId }))
    })
    if (!suggested.length) {
      setFormError(all ? 'No hay equipos libres en ninguna categoría' : 'No hay equipos libres para emparejar')
      return
    }

    const late = lateness(categoryMatches
      .filter(m => !currentJornadaMatchdayIds.includes(m.matchday_id))
      .map(m => ({ night: m.date || String(m.matchday_id), hour: m.hour, home: String(m.local_team_id), away: String(m.visit_team_id) })))

    const drafts = [...matches]
    for (const p of orderForSlots(suggested, late)) {
      const created = buildMatch(p.home, p.away, drafts, p.categoryId)
      if (!created) break
      drafts.push(created)
    }
    setMatches(drafts)
    setPick('')
  }

  function updateDraft(id, changes) {
    setMatches(prev => prev.map(m => (m.id === id ? { ...m, ...changes } : m)))
  }

  if (!matchday) {
    return (
      <div className="matches-editor-empty">
        Selecciona o crea una jornada para agregar partidos
      </div>
    )
  }

  const isEditing = !!editingMatchId

  // ---- Revisión ----
  const freeTeams = categoryTeams.filter(t => !usedTeamIds.has(String(t.id)))
  const slotCount = {}
  ;[
    ...occupyingMatches.map(m => `${m.branch_id}|${m.field_id}|${(m.hour || '').slice(0, 5)}`),
    ...matches.map(m => `${m.branchId}|${m.field}|${m.time}`)
  ].forEach(key => { slotCount[key] = (slotCount[key] || 0) + 1 })
  const clashes = Object.values(slotCount).filter(n => (n as number) > 1).length
  const repeated = matches.filter(m => playedPairs.has(pairKey(m.homeTeamId, m.awayTeamId)))
  const teamName = id => teams.find(t => String(t.id) === String(id))?.name || '—'

  const checks = [
    {
      ok: freeTeams.length <= 1,
      text: `${matches.length + existingMatches.length} partidos · ` + (freeTeams.length === 0
        ? 'todos los equipos juegan'
        : freeTeams.length === 1
          ? `descansa ${freeTeams[0].name}`
          : `${freeTeams.length} equipos sin rival`)
    },
    ...(freeTeams.length === 1 && currentHistory.restedLast.has(String(freeTeams[0].id))
      ? [{ ok: false, text: `${freeTeams[0].name} también descansó la jornada pasada` }]
      : []),
    { ok: clashes === 0, text: clashes === 0 ? 'Sin choques de horario en las canchas' : `${clashes} cancha${clashes === 1 ? '' : 's'} con dos partidos a la misma hora` },
    repeated.length === 0
      ? { ok: true, text: 'Ningún cruce repetido' }
      : { ok: false, text: `${repeated.map(m => `${teamName(m.homeTeamId)} vs ${teamName(m.awayTeamId)}`).join(', ')} ya se jugó` }
  ]

  return (
    <div className="matches-editor">
      {/* ---- Programación ---- */}
      <div className="mce-settings">
        <div className="mce-cats">
          <span className="mce-label">Categoría</span>
          <PillGroup
            label="Categoría"
            options={categories.map(cat => ({ value: String(cat.id), label: CATEGORY_LABELS[cat.type] || cat.type }))}
            value={String(draftMatch.categoryId)}
            onChange={value => { setDraftMatch(prev => ({ ...prev, categoryId: value, homeTeamId: '', awayTeamId: '' })); setPick('') }}
          />
        </div>
        <Field as="select" label="Sede" value={draftMatch.branchId} disabled={loadingData || !branches.length}
          onChange={e => setDraftMatch(prev => ({ ...prev, branchId: e.target.value, field: '' }))}>
          {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </Field>
        <Field label="Primer partido" type="time" value={firstTime} onChange={e => setFirstTime(e.target.value)} />
        <Field as="select" label="Duración + descanso" value={slotMinutes} onChange={e => setSlotMinutes(e.target.value)}>
          {SLOT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Field>
        <Field as="select" label="Fase" value={draftMatch.type} onChange={e => setDraftMatch(prev => ({ ...prev, type: e.target.value }))}>
          {STAGE_OPTIONS.map(stage => <option key={stage.value} value={stage.value}>{stage.label}</option>)}
        </Field>
      </div>

      {formError && <div className="form-error" role="alert">{formError}</div>}

      <div className="adm-split">
        <section className="adm-main">
          <SectionHeader
            title="Partidos"
            action={
              <span className="mce-suggest">
                <Button variant="ghost" size="sm" onClick={() => handleSuggest(false)} disabled={freeTeams.length < 2}
                  icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" /></svg>}>
                  Sugerir cruces
                </Button>
                {categories.length > 1 && (
                  <Button variant="ghost" size="sm" onClick={() => handleSuggest(true)}>Toda la noche</Button>
                )}
              </span>
            }
          />

          {/* Ya guardados en esta jornada (se pueden corregir) */}
          {existingMatches.map((match, i) => {
            const matchCategoryId = categoryIdForMatchday(match.matchday_id)
            const matchCategory = categories.find(cat => String(cat.id) === String(matchCategoryId))
            return (
              <div key={match.id} className={`mce-slot is-saved ${String(editingMatchId) === String(match.id) ? 'is-editing' : ''}`} style={{ '--i': i } as CSSProperties}>
                <span className="mce-time">{(match.hour || '').slice(0, 5)}</span>
                <span className="mce-team" style={{ '--team-c': teamColor(match.local_team) } as CSSProperties}><i />{match.local_team?.name}</span>
                <span className="mce-vs">vs</span>
                <span className="mce-team" style={{ '--team-c': teamColor(match.visit_team) } as CSSProperties}><i />{match.visit_team?.name}</span>
                <span className="mce-field">
                  {match.field?.name}
                  <small>{[matchCategory && (CATEGORY_LABELS[matchCategory.type] || matchCategory.type), match.type !== 'Regular' && STAGE_LABELS[match.type], match.status].filter(Boolean).join(' · ')}</small>
                </span>
                <span className="mce-row-actions">
                  <RowMenu
                    label={`Opciones de ${match.local_team?.name} vs ${match.visit_team?.name}`}
                    items={[
                      { label: 'Editar', onSelect: () => handleEditExisting(match) },
                      { label: match.status === 'Pospuesto' ? 'Pospuesto…' : 'Posponer', onSelect: () => setIncident({ match, tab: 'posponer' }), disabled: match.status === 'Por aprobar' },
                      { label: 'Reprogramar', onSelect: () => setIncident({ match, tab: 'reprogramar' }), disabled: match.status === 'Por aprobar' },
                      { label: 'Forfeit', onSelect: () => setIncident({ match, tab: 'forfeit' }), disabled: match.status === 'Por aprobar' },
                      ...(match.status === 'Pendiente' || match.status === 'Pospuesto'
                        ? [{ label: 'Eliminar', danger: true, onSelect: () => handleDeleteExisting(match) }]
                        : [])
                    ]}
                  />
                </span>
              </div>
            )
          })}

          {/* Armados en esta sesión (aún sin guardar) */}
          {matches.map((match, i) => {
            const home = teams.find(t => String(t.id) === String(match.homeTeamId))
            const away = teams.find(t => String(t.id) === String(match.awayTeamId))
            const isRepeated = playedPairs.has(pairKey(match.homeTeamId, match.awayTeamId))
            return (
              <div key={match.id} className={`mce-slot ${isRepeated ? 'is-warn' : ''}`} style={{ '--i': i } as CSSProperties}>
                <input className="mce-time-input" type="time" value={match.time} aria-label="Hora" onChange={e => updateDraft(match.id, { time: e.target.value })} />
                <span className="mce-team" style={{ '--team-c': teamColor(home) } as CSSProperties}><i />{home?.name}</span>
                <span className="mce-vs">vs</span>
                <span className="mce-team" style={{ '--team-c': teamColor(away) } as CSSProperties}><i />{away?.name}</span>
                <select className="mce-field-select" value={match.field} aria-label="Cancha" onChange={e => updateDraft(match.id, { field: e.target.value })}>
                  {fields.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <button type="button" className="mce-x" onClick={() => handleRemoveMatch(match.id)} aria-label={`Quitar ${home?.name} vs ${away?.name}`}>×</button>
              </div>
            )
          })}

          {matches.length === 0 && existingMatches.length === 0 && (
            <p className="mce-empty">Sin partidos. Toca dos equipos de la derecha o usa “Sugerir cruces”.</p>
          )}

          {/* Corregir un partido ya guardado */}
          {isEditing && (
            <div className="mce-edit">
              <SectionHeader as="h3" title="Editar partido" plain />
              <div className="mce-edit-grid">
                <div className="mce-edit-team">
                  <span className="mce-label">Local</span>
                  <TeamSelect teams={categoryTeams} value={draftMatch.homeTeamId} placeholder="Selecciona un equipo" onChange={teamId => setDraftMatch(prev => ({ ...prev, homeTeamId: teamId }))} />
                </div>
                <div className="mce-edit-team">
                  <span className="mce-label">Visitante</span>
                  <TeamSelect teams={categoryTeams} value={draftMatch.awayTeamId} placeholder="Selecciona un equipo" onChange={teamId => setDraftMatch(prev => ({ ...prev, awayTeamId: teamId }))} />
                </div>
                <Field as="select" label="Cancha" value={draftMatch.field} disabled={!fields.length || loadingFields} onChange={e => setDraftMatch(prev => ({ ...prev, field: e.target.value }))}>
                  {fields.length === 0 && <option value="">Sin canchas</option>}
                  {fields.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                </Field>
                <Field label="Hora" type="time" value={draftMatch.time} onChange={e => setDraftMatch(prev => ({ ...prev, time: e.target.value }))} />
              </div>
              <div className="mce-edit-actions">
                <Button variant="ghost" size="sm" onClick={handleCancelEdit} disabled={savingEdit}>Cancelar</Button>
                <Button size="sm" onClick={handleUpdateMatch} disabled={savingEdit}>{savingEdit ? 'Guardando…' : 'Guardar cambios'}</Button>
              </div>
            </div>
          )}
        </section>

        <aside className="adm-side">
          <SectionHeader as="h3" title="Equipos disponibles" />
          <p className="mce-hint">{pick ? `Elige el rival de ${teamName(pick)}` : 'Toca dos equipos para crear un cruce'}</p>
          {hasDivisions && (
            <Toggle
              className="mce-division-toggle"
              checked={divisionOnlyFor(draftMatch.categoryId)}
              onChange={setDivisionOnly}
              label="Sugerir solo dentro de su división"
            />
          )}
          <div className="mce-pool">
            {categoryTeams.map((team, i) => {
              const used = usedTeamIds.has(String(team.id))
              const picked = pick === String(team.id)
              return (
                <button
                  key={team.id}
                  type="button"
                  className={`mce-chip ${used ? 'is-used' : ''} ${picked ? 'is-picked' : ''}`}
                  style={{ '--team-c': teamColor(team), '--i': Math.min(i, 16) } as CSSProperties}
                  onClick={() => handlePickTeam(team.id)}
                  disabled={used}
                  aria-pressed={picked}
                >
                  <i aria-hidden="true" />{team.name}
                </button>
              )
            })}
            {categoryTeams.length === 0 && <p className="mce-hint">Esta categoría no tiene equipos activos.</p>}
          </div>

          <SectionHeader as="h3" title="Revisión" className="mce-review-head" />
          <ul className="mce-checks">
            {checks.map((c, i) => (
              <li key={i} className={c.ok ? 'is-ok' : 'is-warn'}>
                <span aria-hidden="true">{c.ok ? '✓' : '!'}</span>{c.text}
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {incident && league && (
        <MatchIncidentDialog
          match={{
            ...incident.match,
            context: [matchday?.name, (() => {
              const cat = categories.find(c => String(c.id) === String(categoryIdForMatchday(incident.match.matchday_id)))
              return cat ? (CATEGORY_LABELS[cat.type] || cat.type) : null
            })()].filter(Boolean).join(' · ')
          }}
          league={league}
          seasonMatches={categoryMatches}
          initialTab={incident.tab}
          onClose={() => setIncident(null)}
          onDone={message => { setIncident(null); toast.success(message); setLocalReload(n => n + 1) }}
        />
      )}
    </div>
  )
}

export default MatchdayMatchesEditor
