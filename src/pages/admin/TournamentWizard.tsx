import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'

import CategorySwitcher from '../../components/filters/CategorySwitcher'
import PlayoffBracket from '../../components/match/PlayoffBracket'
import Loader from '../../components/common/Loader'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { Button, Segmented, Stepper, Toggle } from '../../components/ui'

import { useLeague } from '../../context/LeagueContext'
import { useCategory } from '../../context/CategoryContext'
import { useSeason } from '../../context/SeasonContext'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'

import { getTeamsByCategoryId, setTeamDivision } from '../../services/team.service'
import { getDivisionsByCategoryId, createDivision } from '../../services/division.service'
import { getBranchesWithFieldsByLeagueId } from '../../services/branch.service'
import { getMatchDaysByCategoryId, createMatchdayForCategories } from '../../services/matchday.service'
import { getMatchesByMatchDayIds, createMatches, updateMatchDetails } from '../../services/match.service'

import { PLAYOFF_STAGES } from '../../utils/matchStages'
import { calculateTable } from '../../utils/calculateTable'
import {
  distributeTeamsIntoGroups,
  generateGroupMatchups,
  buildRoundsCascade,
  roundLabelForDepth,
  buildCombinedBracket,
  buildCrossoverBrackets
} from '../../utils/tournamentGenerators'

import './TournamentWizard.css'

const GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const GROUP_MATCHDAY_NAME = 'Fase de Grupos'
const PLAYOFF_MATCHDAY_NAME = 'Playoffs'

// Rediseño 2027 · pasos del asistente (maqueta "AdminTorneo")
const STEPS = [
  { label: 'Grupos', sub: 'Reparte los equipos inscritos en grupos' },
  { label: 'Partidos de grupo', sub: 'Todos contra todos, dentro de cada grupo' },
  { label: 'Playoffs', sub: 'Siembra el bracket con los mejores de cada grupo' }
]

const PLAYOFF_MODES = [
  { value: 'combined', title: 'Bracket combinado', desc: 'Todos los clasificados en un solo bracket, sembrados por su lugar en el grupo. Si no alcanzan una llave completa, entran los mejores segundos.' },
  { value: 'crossover', title: 'Cruce de grupos', desc: 'Cada grupo se enfrenta con otro (1° A vs 2° B…) o juega su propia final.' }
]

function teamBar(t) {
  return { '--bar-c': t.primary_color || 'var(--off)' } as CSSProperties
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function groupByKey(items, key) {
  const groups: Record<string, any[]> = {}
  items.forEach(item => {
    const k = item[key]
    if (!groups[k]) groups[k] = []
    groups[k].push(item)
  })
  return groups
}

function TournamentWizard() {
  const { league, loading: leagueLoading } = useLeague()
  const { categories, category, setCategory } = useCategory()
  const { season } = useSeason()
  const toast = useToast()
  const confirm = useConfirm()

  const [loading, setLoading] = useState(true)
  const [teams, setTeams] = useState([])
  const [divisions, setDivisions] = useState([])
  const [branches, setBranches] = useState([])
  const [matchdays, setMatchdays] = useState([])
  const [matches, setMatches] = useState([])
  const [busy, setBusy] = useState(false)
  // Paso que se está viendo; null = el que toca según el avance del torneo
  const [view, setView] = useState<number | null>(null)

  // --- Paso 1: grupos ---
  const [numGroups, setNumGroups] = useState(4)

  // --- Paso 2: partidos de grupo ---
  const [matchesPerTeam, setMatchesPerTeam] = useState(3)
  const [groupDefaults, setGroupDefaults] = useState({ date: todayISO(), branchId: '', field: '', time: '09:00' })
  const [draftGroupMatches, setDraftGroupMatches] = useState(null)
  const [editingSavedMatchId, setEditingSavedMatchId] = useState(null)

  // --- Paso 3: playoffs ---
  const [autoPlayoffs, setAutoPlayoffs] = useState(true)
  const [advanceMode, setAdvanceMode] = useState('top2')
  const [playoffMode, setPlayoffMode] = useState('combined')
  const [groupPairings, setGroupPairings] = useState({})
  const [playoffDefaults, setPlayoffDefaults] = useState({ date: todayISO(), branchId: '', field: '', time: '09:00' })
  const [draftPlayoffBrackets, setDraftPlayoffBrackets] = useState(null)

  useEffect(() => {
    if (!category) {
      setTeams([]); setDivisions([]); setMatches([])
      setLoading(false)
      return
    }
    loadAll()
  }, [category?.id])

  useEffect(() => {
    if (!league?.id) return
    getBranchesWithFieldsByLeagueId(league.id)
      .then(data => {
        setBranches(data || [])
        const defaultBranchId = data?.[0]?.id || ''
        const defaultField = data?.[0]?.Field?.[0]?.id || ''
        setGroupDefaults(prev => prev.branchId ? prev : { ...prev, branchId: defaultBranchId, field: defaultField })
        setPlayoffDefaults(prev => prev.branchId ? prev : { ...prev, branchId: defaultBranchId, field: defaultField })
      })
      .catch(err => console.error(err))
  }, [league?.id])

  async function loadAll() {
    try {
      setLoading(true)
      const [teamsData, divisionsData, matchdaysData] = await Promise.all([
        getTeamsByCategoryId(category.id),
        getDivisionsByCategoryId(category.id),
        getMatchDaysByCategoryId(category.id)
      ])

      const matchdayIds = (matchdaysData || []).map(md => md.id)
      const matchesData = matchdayIds.length ? await getMatchesByMatchDayIds(matchdayIds) : []

      setTeams(teamsData || [])
      setDivisions(divisionsData || [])
      setMatchdays(matchdaysData || [])
      setMatches(matchesData || [])
    } catch (err) {
      console.error(err)
      toast.error('No se pudo cargar la información del torneo')
    } finally {
      setLoading(false)
    }
  }

  function fieldsFor(branchId) {
    if (!branchId) return []
    const branch = branches.find(b => String(b.id) === String(branchId))
    return branch?.Field || []
  }

  const activeDivisions = divisions.filter(d => d.active !== false)
  const divisionsWithTeams = activeDivisions.map(d => ({
    ...d,
    teams: teams.filter(t => t.division_id === d.id)
  }))
  const unassignedTeams = teams.filter(t => !t.division_id)
  const groupsReady = activeDivisions.length > 0 && unassignedTeams.length === 0 && teams.length > 0

  const groupMatches = matches.filter(m => m.type === 'Regular')
  const playoffMatches = matches.filter(m => PLAYOFF_STAGES.includes(m.type))
  const groupMatchesPlayed = groupMatches.filter(m => m.status === 'Terminado').length
  const allGroupMatchesDone = groupMatches.length > 0 && groupMatchesPlayed === groupMatches.length

  const autoStep = !groupsReady ? 0 : groupMatches.length === 0 || (!allGroupMatchesDone && playoffMatches.length === 0 && !draftPlayoffBrackets) ? 1 : 2
  const stepLocked = [false, !groupsReady, groupMatches.length === 0]
  const stepDone = [groupsReady, allGroupMatchesDone, playoffMatches.length > 0]
  const shown = view ?? autoStep

  // Al cambiar de categoría vuelve al paso que le toca
  useEffect(() => { setView(null) }, [category?.id])

  // Autogenera el BORRADOR del bracket (no lo guarda) en cuanto la fase de
  // grupos termina, si el admin dejó prendido el switch — así solo falta
  // revisar sede/cancha/hora y confirmar, en vez de tener que acordarse de
  // venir a darle clic a "Generar". También descarta el borrador si cambia
  // el modo/avance después de generado — si no, se quedaría viendo un
  // bracket armado con la configuración anterior sin darse cuenta.
  useEffect(() => {
    if (playoffMatches.length > 0) return
    if (autoPlayoffs && allGroupMatchesDone) {
      buildPlayoffDraft()
    } else {
      setDraftPlayoffBrackets(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlayoffs, allGroupMatchesDone, playoffMatches.length, playoffMode, advanceMode, groupPairings])

  // ============== PASO 1: GRUPOS ==============

  async function handleGenerateGroups() {
    try {
      setBusy(true)
      const groupedTeams = distributeTeamsIntoGroups(teams, numGroups)
      const createdDivisions = []
      for (let i = 0; i < numGroups; i++) {
        const div = await createDivision(category.id, `Grupo ${GROUP_LETTERS[i]}`)
        createdDivisions.push(div)
      }
      await Promise.all(
        groupedTeams.flatMap((groupTeams, i) =>
          groupTeams.map(team => setTeamDivision(team.id, createdDivisions[i].id))
        )
      )
      toast.success('Grupos generados')
      await loadAll()
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudieron generar los grupos')
    } finally {
      setBusy(false)
    }
  }

  async function handleMoveTeam(team, newDivisionId) {
    try {
      await setTeamDivision(team.id, newDivisionId || null)
      setTeams(prev => prev.map(t => t.id === team.id ? { ...t, division_id: newDivisionId || null } : t))
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo mover el equipo')
    }
  }

  async function handleReshuffleGroups() {
    if (groupMatches.length > 0) {
      const ok = await confirm({
        message: 'Ya hay partidos de grupo generados. Volver a repartir los equipos NO borra esos partidos, así que podrían quedar con equipos de otro grupo. ¿Quieres continuar de todos modos?',
        confirmLabel: 'Repartir de todos modos',
        danger: true
      })
      if (!ok) return
    }

    try {
      setBusy(true)
      const groupedTeams = distributeTeamsIntoGroups(teams, activeDivisions.length)
      await Promise.all(
        groupedTeams.flatMap((groupTeams, i) =>
          groupTeams.map(team => setTeamDivision(team.id, activeDivisions[i].id))
        )
      )
      toast.success('Equipos repartidos de nuevo')
      await loadAll()
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo repartir de nuevo')
    } finally {
      setBusy(false)
    }
  }

  // ============== PASO 2: PARTIDOS DE GRUPO ==============

  function buildGroupDraft() {
    const draft = []
    divisionsWithTeams.forEach(d => {
      generateGroupMatchups(d.teams, matchesPerTeam).forEach(({ a, b, repeat }) => {
        draft.push({
          key: `${d.id}-${a.id}-${b.id}-${draft.length}`,
          divisionId: d.id,
          divisionName: d.name,
          teamOptions: d.teams,
          homeTeamId: a.id,
          awayTeamId: b.id,
          repeat,
          date: groupDefaults.date,
          branchId: groupDefaults.branchId,
          field: groupDefaults.field,
          time: groupDefaults.time
        })
      })
    })
    setDraftGroupMatches(draft)
  }

  function updateDraftGroupMatch(key, changes) {
    setDraftGroupMatches(prev => prev.map(m => m.key === key ? { ...m, ...changes } : m))
  }

  async function handleSaveGroupMatches() {
    if (!draftGroupMatches?.length) return

    try {
      setBusy(true)
      const matchdayRows = await createMatchdayForCategories(GROUP_MATCHDAY_NAME, groupDefaults.date, [category.id])
      const matchdayId = matchdayRows[0].id

      await createMatches(draftGroupMatches.map(m => ({
        date: m.date,
        time: m.time,
        type: 'Regular',
        homeTeamId: m.homeTeamId,
        awayTeamId: m.awayTeamId,
        branchId: m.branchId,
        field: m.field,
        matchdayId
      })))

      toast.success(`${draftGroupMatches.length} partidos de grupo creados`)
      setDraftGroupMatches(null)
      await loadAll()
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudieron guardar los partidos')
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveMatchEdit(match, changes) {
    try {
      await updateMatchDetails(match.id, {
        homeTeamId: changes.homeTeamId ?? match.local_team.id,
        awayTeamId: changes.awayTeamId ?? match.visit_team.id,
        branchId: changes.branchId ?? match.branch_id,
        field: changes.field ?? match.field_id,
        time: changes.time ?? match.hour,
        date: changes.date ?? match.date,
        type: match.type,
        matchdayId: match.matchday_id
      })
      toast.success('Partido actualizado')
      setEditingSavedMatchId(null)
      await loadAll()
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo actualizar el partido')
    }
  }

  // ============== PASO 3: PLAYOFFS ==============

  function setPairing(divisionId, targetId) {
    setGroupPairings(prev => {
      const next = { ...prev }
      Object.keys(next).forEach(k => {
        if (next[k] === divisionId || next[k] === targetId) next[k] = null
      })
      next[divisionId] = targetId || null
      if (targetId) next[targetId] = divisionId
      return next
    })
  }

  function buildPlayoffDraft() {
    const perGroup = advanceMode === 'top1' ? 1 : 2
    const tiebreakers = league?.tiebreaker_config

    // Los clasificados salen de la TABLA de cada grupo (antes se tomaba el
    // orden en que venían los equipos).
    const rankedDivisions = divisionsWithTeams.map(d => {
      const ids = new Set(d.teams.map(t => String(t.id)))
      const order = calculateTable(groupMatches, d.teams, tiebreakers).map(r => String(r.id)).filter(id => ids.has(id))
      const pos = new Map<string, number>(order.map((id: string, i: number) => [id, i]))
      return { ...d, teams: [...d.teams].sort((a, b) => (pos.get(String(a.id)) ?? 99) - (pos.get(String(b.id)) ?? 99)) }
    })
    // Mejores segundos (de grupos distintos): misma tabla, sin enfrentamiento directo.
    const rankCandidates = list => {
      const order = calculateTable(groupMatches, list, tiebreakers).map(r => String(r.id))
      return [...list].sort((a, b) => order.indexOf(String(a.id)) - order.indexOf(String(b.id)))
    }

    if (playoffMode === 'crossover') {
      const brackets = buildCrossoverBrackets(rankedDivisions, groupPairings, perGroup)
      setDraftPlayoffBrackets(brackets.map(b => ({
        ...b,
        rounds: buildRoundsCascade(b.round1),
        matches: b.round1.map((pair, i) => ({
          key: `${b.divisionId}-${i}`,
          homeTeamId: pair[0].id,
          awayTeamId: pair[1].id,
          teamOptions: [pair[0], pair[1]],
          date: playoffDefaults.date,
          branchId: playoffDefaults.branchId,
          field: playoffDefaults.field,
          time: playoffDefaults.time
        }))
      })))
    } else {
      const { round1, size, wildcards } = buildCombinedBracket(rankedDivisions, perGroup, rankCandidates)
      const rounds = buildRoundsCascade(round1)
      setDraftPlayoffBrackets([{
        label: 'Bracket combinado',
        size,
        rounds,
        wildcards: wildcards.map(t => t.name),
        matches: round1.map((pair, i) => ({
          key: `combined-${i}`,
          homeTeamId: pair[0].id,
          awayTeamId: pair[1].id,
          teamOptions: [pair[0], pair[1]],
          date: playoffDefaults.date,
          branchId: playoffDefaults.branchId,
          field: playoffDefaults.field,
          time: playoffDefaults.time
        }))
      }])
    }
  }

  function updateDraftPlayoffMatch(bracketIndex, key, changes) {
    setDraftPlayoffBrackets(prev => prev.map((b, i) => i !== bracketIndex ? b : {
      ...b,
      matches: b.matches.map(m => m.key === key ? { ...m, ...changes } : m)
    }))
  }

  // Cada bracket (en "Cruce de grupos" puede haber varios independientes, y
  // en "Bracket combinado" solo uno) se guarda en su PROPIA jornada — así,
  // al mostrarlos, se agrupan por matchday_id en vez de mezclarse todos bajo
  // la misma etapa, que es justo lo que NO se quería en el modo cruce.
  async function handleSavePlayoffs() {
    if (!draftPlayoffBrackets?.length) return

    try {
      setBusy(true)

      for (const b of draftPlayoffBrackets) {
        const matchdayName = `${PLAYOFF_MATCHDAY_NAME} · ${b.label}`
        const matchdayRows = await createMatchdayForCategories(matchdayName, playoffDefaults.date, [category.id])
        const matchdayId = matchdayRows[0].id
        const stage = roundLabelForDepth(b.rounds.length, 0)

        await createMatches(b.matches.map(m => ({
          date: m.date,
          time: m.time,
          type: stage,
          homeTeamId: m.homeTeamId,
          awayTeamId: m.awayTeamId,
          branchId: m.branchId,
          field: m.field,
          matchdayId
        })))
      }

      toast.success('Playoffs creados')
      setDraftPlayoffBrackets(null)
      await loadAll()
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudieron guardar los playoffs')
    } finally {
      setBusy(false)
    }
  }

  const playoffMatchdayIds = [...new Set(playoffMatches.map(m => m.matchday_id))]
  const playoffBrackets = playoffMatchdayIds.map(matchdayId => {
    const mdMatches = playoffMatches.filter(m => m.matchday_id === matchdayId)
    const matchesByStage = {}
    PLAYOFF_STAGES.forEach(stage => {
      matchesByStage[stage] = mdMatches
        .filter(m => m.type === stage)
        .sort((a, b) => `${a.date} ${a.hour}`.localeCompare(`${b.date} ${b.hour}`))
    })
    const finalMatch = matchesByStage['Final']?.[0]
    const champion = finalMatch && finalMatch.status === 'Terminado'
      ? (finalMatch.local_points > finalMatch.visit_points ? finalMatch.local_team : finalMatch.visit_team)
      : null
    const matchday = matchdays.find(md => md.id === matchdayId)
    return { matchdayId, label: matchday?.name || 'Playoffs', matchesByStage, champion }
  })

  const isLoading = leagueLoading || loading

  return (
    <div className="app-layout">
      <Loader show={isLoading} label="Cargando..." />
      <main className="tournament-wizard-container">
        <AdminPageHeader eyebrow={`Fase final · ${season?.name || 'Temporada'}`} title="Asistente de torneo">
          <p className="adm-head-help">Arma los grupos, genera los partidos y crea el bracket de playoffs — todo desde esta pantalla.</p>
        </AdminPageHeader>

        <CategorySwitcher categories={categories} active={category} onChange={setCategory}/>

        {category && (
          <div className="tw-steps">
            <nav className="tw-stepn" aria-label="Pasos del torneo">
              {STEPS.map((st, i) => (
                <button
                  key={st.label}
                  type="button"
                  className={`tw-stepn-item ${shown === i ? 'is-on' : ''} ${stepDone[i] ? 'is-done' : ''}`}
                  aria-current={shown === i ? 'step' : undefined}
                  disabled={stepLocked[i]}
                  onClick={() => setView(i)}
                >
                  <span className="tw-stepn-num">{stepDone[i] ? '✓' : String(i + 1).padStart(2, '0')}</span>
                  <span className="tw-stepn-label">{st.label}</span>
                  <span className="tw-stepn-sub">
                    {i === 1 && groupMatches.length > 0 ? `${groupMatchesPlayed}/${groupMatches.length} jugados` : st.sub}
                  </span>
                </button>
              ))}
            </nav>

            {/* PASO 1: GRUPOS */}
            <section className="tw-step" hidden={shown !== 0}>
              <div className="tw-step-body">
                {activeDivisions.length === 0 ? (
                  <div className="tw-field-row">
                    <span className="tw-field-label">Grupos</span>
                    <Stepper value={numGroups} onChange={setNumGroups} min={2} max={6} label="grupos" />
                    <span className="tw-hint">{teams.length} equipos inscritos · ~{Math.ceil(teams.length / numGroups)} por grupo</span>
                    <Button variant="accent" arrow disabled={busy || teams.length === 0} onClick={handleGenerateGroups} className="tw-push">
                      Sortear grupos
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="tw-groups-grid">
                      {divisionsWithTeams.map((d, di) => (
                        <div key={d.id} className="tw-group-card" style={{ '--i': di } as CSSProperties}>
                          <h4>{d.name} <span className="tw-group-count">{d.teams.length}</span></h4>
                          {d.teams.map(t => (
                            <div key={t.id} className="tw-group-team-row">
                              <span className="tw-bar" style={teamBar(t)} aria-hidden="true" />
                              <span className="tw-group-team-name">{t.name}</span>
                              <select value="" onChange={e => e.target.value && handleMoveTeam(t, Number(e.target.value))}>
                                <option value="">mover a…</option>
                                {activeDivisions.filter(od => od.id !== d.id).map(od => (
                                  <option key={od.id} value={od.id}>{od.name}</option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      ))}
                      {unassignedTeams.length > 0 && (
                        <div className="tw-group-card tw-group-card-unassigned">
                          <h4>Sin grupo</h4>
                          {unassignedTeams.map(t => (
                            <div key={t.id} className="tw-group-team-row">
                              <span className="tw-bar" style={teamBar(t)} aria-hidden="true" />
                              <span className="tw-group-team-name">{t.name}</span>
                              <select value="" onChange={e => e.target.value && handleMoveTeam(t, Number(e.target.value))}>
                                <option value="">mover a…</option>
                                {activeDivisions.map(od => (
                                  <option key={od.id} value={od.id}>{od.name}</option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="tw-actions">
                      <Button variant="ghost" disabled={busy} onClick={handleReshuffleGroups}>Sortear de nuevo</Button>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* PASO 2: PARTIDOS DE GRUPO */}
            <section className="tw-step" hidden={shown !== 1}>
              <div className="tw-step-body">
                {!groupsReady ? (
                  <div className="tw-locked-note">🔒 Asigna todos los equipos a un grupo primero</div>
                ) : groupMatches.length > 0 ? (
                  <div className="tw-match-groups">
                    {divisionsWithTeams.map(d => {
                      const ms = groupMatches.filter(m => m.local_team?.division_id === d.id || m.visit_team?.division_id === d.id)
                      if (ms.length === 0) return null
                      return (
                        <div key={d.id} className="tw-match-group-col">
                          <h4>{d.name}</h4>
                          {ms.map(m => (
                            <MatchRow
                              key={m.id}
                              match={m}
                              teamOptions={d.teams}
                              branches={branches}
                              fieldsFor={fieldsFor}
                              editing={editingSavedMatchId === m.id}
                              onEdit={() => setEditingSavedMatchId(m.id)}
                              onCancel={() => setEditingSavedMatchId(null)}
                              onSave={changes => handleSaveMatchEdit(m, changes)}
                            />
                          ))}
                        </div>
                      )
                    })}
                  </div>
                ) : draftGroupMatches ? (
                  <>
                    <div className="tw-match-groups">
                      {Object.entries(groupByKey(draftGroupMatches, 'divisionName')).map(([dname, ms]) => (
                        <div key={dname} className="tw-match-group-col">
                          <h4>{dname}</h4>
                          {ms.map(m => (
                            <DraftMatchRow
                              key={m.key}
                              match={m}
                              branches={branches}
                              fieldsFor={fieldsFor}
                              onChange={changes => updateDraftGroupMatch(m.key, changes)}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                    <div className="tw-actions">
                      <Button variant="ghost" onClick={buildGroupDraft}>Regenerar emparejamientos</Button>
                      <Button variant="accent" arrow disabled={busy} onClick={handleSaveGroupMatches}>
                        Guardar {draftGroupMatches.length} partidos
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="tw-field-row">
                      <span className="tw-field-label">Partidos por equipo</span>
                      <Stepper value={matchesPerTeam} onChange={setMatchesPerTeam} min={1} max={8} label="partidos por equipo" />
                    </div>
                    <ScheduleDefaults defaults={groupDefaults} branches={branches} fieldsFor={fieldsFor} onChange={setGroupDefaults} />
                    <div className="tw-actions">
                      <Button variant="accent" arrow onClick={buildGroupDraft}>Generar calendario de grupos</Button>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* PASO 3: PLAYOFFS */}
            <section className="tw-step" hidden={shown !== 2}>
              <div className="tw-step-body">
                {groupMatches.length === 0 ? (
                  <div className="tw-locked-note">🔒 Genera los partidos de grupo primero</div>
                ) : playoffMatches.length > 0 ? (
                  <>
                    <p className="tw-summary">Ronda 1 ya creada. Cuando sepas los resultados, crea la siguiente ronda desde "Agregar Partidos" (elige la jornada del bracket correspondiente) — cada bracket se actualiza solo conforme vayas registrando resultados.</p>
                    {playoffBrackets.map(b => (
                      <div key={b.matchdayId} className="tw-bracket-block">
                        <h4 className="tw-bracket-block-title">🏆 {b.label}</h4>
                        {b.champion && (
                          <div className="tw-success-banner">🏆 Campeón: {b.champion.name}</div>
                        )}
                        <PlayoffBracket matchesByStage={b.matchesByStage} championId={b.champion?.id} />
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    <div className="tw-switch-row">
                      <Toggle checked={autoPlayoffs} onChange={setAutoPlayoffs} ariaLabel="Armar el borrador automáticamente" />
                      <div>
                        <div className="tw-switch-label">Armar el borrador automáticamente al terminar la fase de grupos</div>
                        <div className="tw-hint">Igual tienes que revisar sede/cancha/hora y guardar — esto solo te ahorra el paso de generarlo tú</div>
                      </div>
                    </div>

                    <h3 className="tw-q">¿Cómo se cruzan en playoffs?</h3>
                    <div className="tw-opts" role="radiogroup" aria-label="Cómo armar los playoffs">
                      {PLAYOFF_MODES.map((o, oi) => (
                        <button
                          key={o.value}
                          type="button"
                          role="radio"
                          aria-checked={playoffMode === o.value}
                          className={`tw-opt ${playoffMode === o.value ? 'is-on' : ''}`}
                          style={{ '--i': oi } as CSSProperties}
                          onClick={() => setPlayoffMode(o.value)}
                        >
                          <span className="tw-opt-title">{o.title}</span>
                          <span className="tw-opt-desc">{o.desc}</span>
                        </button>
                      ))}
                    </div>

                    <div className="tw-field-row">
                      <span className="tw-field-label">Clasifican por grupo</span>
                      <Segmented<string>
                        label="Clasifican por grupo"
                        options={[{ value: 'top1', label: 'Top 1' }, { value: 'top2', label: 'Top 2' }]}
                        value={advanceMode}
                        onChange={setAdvanceMode}
                      />
                      <span className="tw-hint">{activeDivisions.length * (advanceMode === 'top2' ? 2 : 1)} equipos en playoffs</span>
                    </div>

                    {playoffMode === 'crossover' && (
                      <div className="tw-pairing-list">
                        {activeDivisions.map(d => (
                          <div key={d.id} className="tw-pairing-row">
                            <span className="tw-pairing-name">{d.name}</span>
                            <span className="tw-hint">se enfrenta con</span>
                            <select value={groupPairings[d.id] || ''} onChange={e => setPairing(d.id, e.target.value ? Number(e.target.value) : null)}>
                              <option value="">— su propia final —</option>
                              {activeDivisions.filter(od => od.id !== d.id).map(od => (
                                <option key={od.id} value={od.id}>{od.name}</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="tw-progress-row">
                      <div className="tw-progress-track"><div className="tw-progress-fill" style={{ width: `${groupMatches.length ? (groupMatchesPlayed / groupMatches.length * 100) : 0}%` }} /></div>
                      <span className="tw-hint">{groupMatchesPlayed}/{groupMatches.length} partidos de grupo jugados</span>
                    </div>

                    {draftPlayoffBrackets ? (
                      <>
                        <div className="tw-brackets-list">
                          {draftPlayoffBrackets.map((b, bi) => (
                            <div key={bi} className="tw-mini-bracket-card">
                              <h4>🏆 {b.label}</h4>
                              {b.wildcards?.length > 0 && (
                                <p className="tw-wildcards">
                                  Para completar la llave {b.wildcards.length === 1 ? 'entra el mejor siguiente lugar' : `entran los ${b.wildcards.length} mejores siguientes lugares`}: <b>{b.wildcards.join(', ')}</b>
                                </p>
                              )}
                              {b.matches.map(m => (
                                <DraftMatchRow key={m.key} match={m} branches={branches} fieldsFor={fieldsFor} onChange={changes => updateDraftPlayoffMatch(bi, m.key, changes)} />
                              ))}
                            </div>
                          ))}
                        </div>
                        <div className="tw-actions">
                          <Button variant="ghost" onClick={buildPlayoffDraft}>Regenerar</Button>
                          <Button variant="accent" arrow disabled={busy} onClick={handleSavePlayoffs}>Guardar playoffs</Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <ScheduleDefaults defaults={playoffDefaults} branches={branches} fieldsFor={fieldsFor} onChange={setPlayoffDefaults} />
                        <div className="tw-actions">
                          <Button variant="accent" arrow onClick={buildPlayoffDraft}>
                            {allGroupMatchesDone ? 'Generar playoffs' : 'Generar playoffs (aún faltan partidos de grupo)'}
                          </Button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </section>

            <footer className="tw-foot">
              <Button variant="ghost" disabled={shown === 0} onClick={() => setView(Math.max(0, shown - 1))}>← Atrás</Button>
              <span className="tw-foot-note">Paso {shown + 1} de {STEPS.length}</span>
              {shown < STEPS.length - 1 && (
                <Button variant="solid" arrow disabled={stepLocked[shown + 1]} onClick={() => setView(shown + 1)}>
                  {STEPS[shown + 1].label}
                </Button>
              )}
            </footer>
          </div>
        )}
      </main>
    </div>
  )
}

function ScheduleDefaults({ defaults, branches, fieldsFor, onChange }) {
  return (
    <div className="tw-schedule-defaults">
      <div className="tw-field-group">
        <label>Fecha</label>
        <input type="date" value={defaults.date} onChange={e => onChange({ ...defaults, date: e.target.value })} />
      </div>
      <div className="tw-field-group">
        <label>Sede</label>
        <select value={defaults.branchId} onChange={e => onChange({ ...defaults, branchId: e.target.value, field: fieldsFor(e.target.value)[0]?.id || '' })}>
          {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      <div className="tw-field-group">
        <label>Cancha</label>
        <select value={defaults.field} onChange={e => onChange({ ...defaults, field: e.target.value })}>
          {fieldsFor(defaults.branchId).map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </div>
      <div className="tw-field-group">
        <label>Hora</label>
        <input type="time" value={defaults.time} onChange={e => onChange({ ...defaults, time: e.target.value })} />
      </div>
    </div>
  )
}

function DraftMatchRow({ match, branches, fieldsFor, onChange }) {
  return (
    <div className={`tw-match-row ${match.repeat ? 'repeat' : ''}`}>
      {match.repeat && <span className="tw-repeat-tag">Repetido</span>}
      <select value={match.homeTeamId} onChange={e => onChange({ homeTeamId: Number(e.target.value) })}>
        {match.teamOptions.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <span className="tw-vs">vs</span>
      <select value={match.awayTeamId} onChange={e => onChange({ awayTeamId: Number(e.target.value) })}>
        {match.teamOptions.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <input type="date" value={match.date} onChange={e => onChange({ date: e.target.value })} />
      <select value={match.branchId} onChange={e => onChange({ branchId: e.target.value, field: fieldsFor(e.target.value)[0]?.id || '' })}>
        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <select value={match.field} onChange={e => onChange({ field: e.target.value })}>
        {fieldsFor(match.branchId).map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <input type="time" value={match.time} onChange={e => onChange({ time: e.target.value })} />
    </div>
  )
}

function MatchRow({ match, teamOptions, branches, fieldsFor, editing, onEdit, onCancel, onSave }) {
  const [draft, setDraft] = useState(null)

  if (!editing) {
    return (
      <div className="tw-match-row">
        <span>{match.local_team?.name}</span>
        <span className="tw-vs">vs</span>
        <span>{match.visit_team?.name}</span>
        <span className="tw-match-meta">{match.date} · {match.hour?.slice(0, 5)} · {match.branch?.name} · {match.field?.name}</span>
        <span className={`tw-match-status ${match.status === 'Terminado' ? 'done' : ''}`}>
          {match.status === 'Terminado' ? `${match.local_points}-${match.visit_points}` : match.status}
        </span>
        {match.status !== 'Terminado' && <button className="tw-edit-btn" onClick={onEdit}>✎</button>}
      </div>
    )
  }

  const current = draft || {
    homeTeamId: match.local_team.id,
    awayTeamId: match.visit_team.id,
    date: match.date,
    branchId: match.branch_id,
    field: match.field_id,
    time: match.hour
  }

  return (
    <div className="tw-match-row editing">
      <select value={current.homeTeamId} onChange={e => setDraft({ ...current, homeTeamId: Number(e.target.value) })}>
        {teamOptions.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <span className="tw-vs">vs</span>
      <select value={current.awayTeamId} onChange={e => setDraft({ ...current, awayTeamId: Number(e.target.value) })}>
        {teamOptions.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <input type="date" value={current.date} onChange={e => setDraft({ ...current, date: e.target.value })} />
      <select value={current.branchId} onChange={e => setDraft({ ...current, branchId: e.target.value, field: fieldsFor(e.target.value)[0]?.id || '' })}>
        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <select value={current.field} onChange={e => setDraft({ ...current, field: e.target.value })}>
        {fieldsFor(current.branchId).map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <input type="time" value={current.time} onChange={e => setDraft({ ...current, time: e.target.value })} />
      <button className="tw-mini-btn save" onClick={() => onSave(current)}>✓</button>
      <button className="tw-mini-btn cancel" onClick={onCancel}>✕</button>
    </div>
  )
}

export default TournamentWizard
