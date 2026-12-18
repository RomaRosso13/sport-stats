import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { useSearchParams } from 'react-router-dom'
import { statusClass } from '../../utils/matchResultChange'
import { getContrastText, isValidHex } from '../../utils/colorMath'
import { isMatchLive, PLAY_LABELS } from '../../utils/liveMatch'
import type { MatchPlay, PlayKind } from '../../utils/liveMatch'
import { getPlaysByMatch, recordPlay, startLive, undoLastPlay } from '../../services/live.service'
import { postponeMatch, unpostponeMatch } from '../../services/reschedule.service'
import { POSTPONE_REASONS, reasonLabel } from '../../utils/reschedule'
import { updateMatches } from '../../services/match.service'
import { bumpStat, getIndividualStatsByMatchId } from '../../services/individual_stats.service'
import { getAttendanceByMatchIds, setAttendance } from '../../services/attendance.service'
import { useToast } from '../../context/ToastContext'
import { useUndo } from '../../context/UndoContext'
import { trackAction } from '../../libs/tracker'
import { useLeague } from '../../context/LeagueContext'
import { shortIneligible, useEligibilityGuard } from '../../hooks/useEligibilityGuard'
import { FieldAttendancePanel, FieldStatsPanel } from './FieldRoster'
import { FieldDisciplinePanel } from './FieldDiscipline'
import type { NewSanction } from './FieldDiscipline'
import { addSanction, getSanctionsByMatchIds, removeSanction, setMatchNotes } from '../../services/discipline.service.js'
import type { Sanction } from '../../utils/discipline'
import { orderByAttendance } from '../../utils/fieldRoster'
import type { FieldPlayer, StatKey, StatRow } from '../../utils/fieldRoster'
import { ALL_STAT_KEYS } from '../../constants/statFields'
import './FieldModeMatch.css'
import './FieldRoster.css'

// Rediseño 2027 · Modo cancha (maqueta "AdminCapturaMovil"): pantalla
// oscura, un partido a la vez, dos mitades del color de cada equipo con
// botones grandes (TD +6, +1, +2, Safety), deshacer y registro de jugadas.
//
// Mejoras · A2 + B5: cada jugada se guarda AL MOMENTO (función record_play)
// y queda en la bitácora del partido; los aficionados ven el marcador en
// vivo. Terminar/Enviar y Reabrir también se guardan al momento.
//
// Modo cancha unificado: una sola pantalla para el referi con tres
// pestañas — Marcador, Estadísticas y Asistencia — y todo se guarda al
// instante (bump_stat / setAttendance). Después de cada TD pregunta quién
// anotó y quién lanzó el pase para llenar las estadísticas sin cambiar de
// pestaña.

type Team = { id: number | string; name: string; primary_color?: string | null }
type FieldMatch = {
  id: number | string
  type?: string | null
  status?: string | null
  hour?: string | null
  live_since?: string | null
  submitted_by?: number | string | null
  local_team: Team
  visit_team: Team
  local_score?: number | null
  away_score?: number | null
  local_points?: number | null
  visit_points?: number | null
  field?: { name?: string | null } | null
  referee_notes?: string | null
  /** Mejoras · B3 */
  postponed_reason?: string | null
  incident_note?: string | null
}

type Props = {
  matches: FieldMatch[]
  /** Cambio guardado en la base de datos: actualiza la página sin marcarla "sin guardar". */
  onSync: (match: FieldMatch) => void
  isReferee: boolean
  userId?: number | string | null
  /** Jugadores activos del equipo, ordenados por número. */
  getPlayers: (teamId: Team['id']) => FieldPlayer[]
  categoryId?: number | string | null
  statLabels: Record<string, string>
  /** Mejoras · C1 — estadísticas encendidas de la liga y sus nombres cortos. */
  statKeys: string[]
  statShort: Record<string, string>
}

type Side = 'local' | 'visit'
type Tab = 'marcador' | 'estadisticas' | 'asistencia' | 'disciplina'
type Credit = { playerId: number; stat: StatKey }
type TdPrompt = { matchKey: string; side: Side; playId?: number; step: 'scorer' | 'passer'; scorerId?: number }

const TABS: { key: Tab; label: string }[] = [
  { key: 'marcador', label: 'Marcador' },
  { key: 'estadisticas', label: 'Estadísticas' },
  { key: 'asistencia', label: 'Asistencia' },
  { key: 'disciplina', label: 'Disciplina' },
]
type LiveRow = { local_points: number; visit_points: number; live_since?: string | null; play_id?: number }

const SMALL_PLAYS: { kind: PlayKind; label: string; points: number }[] = [
  { kind: 'pat1', label: '+1', points: 1 },
  { kind: 'pat2', label: '+2', points: 2 },
  { kind: 'safety', label: 'Safety', points: 2 },
]

const STATE_LABEL = { Pendiente: 'POR JUGAR', 'Por aprobar': 'POR APROBAR', Terminado: 'FINAL' }

function sideStyle(team: Team) {
  const bg = isValidHex(team.primary_color ?? undefined) ? (team.primary_color as string) : '#2A2A30'
  return { '--side-bg': bg, '--side-fg': getContrastText(bg) } as CSSProperties
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })

function FieldModeMatch({ matches, onSync, isReferee, userId, getPlayers, categoryId, statLabels, statKeys, statShort }: Props) {
  const toast = useToast()
  const undoBar = useUndo()
  const [searchParams, setSearchParams] = useSearchParams()
  const vista = searchParams.get('vista')
  const tab: Tab = vista === 'asistencia' || vista === 'estadisticas' || vista === 'disciplina' ? vista : 'marcador'
  const [current, setCurrent] = useState(0)
  const [stats, setStats] = useState<Record<string, Record<string, StatRow>>>({})
  const [attendance, setAttendanceMap] = useState<Record<string, Record<string, boolean>>>({})
  const [rosterBusy, setRosterBusy] = useState<string | null>(null)
  const [prompt, setPrompt] = useState<TdPrompt | null>(null)
  const [postponeOpen, setPostponeOpen] = useState(false)
  const [postponeReason, setPostponeReason] = useState<string>('lluvia')
  const [postponeNote, setPostponeNote] = useState('')
  const [credits, setCredits] = useState<Record<string, Credit[]>>({})
  const [plays, setPlays] = useState<Record<string, MatchPlay[]>>({})
  const [period, setPeriod] = useState<Record<string, 1 | 2>>({})
  const [busy, setBusy] = useState(false)
  const [bump, setBump] = useState<{ side: Side; n: number } | null>(null)
  // Mejoras · B6 — sanciones del partido
  const [sanctions, setSanctions] = useState<Record<string, Sanction[]>>({})
  const [disciplineBusy, setDisciplineBusy] = useState(false)

  const i = Math.min(current, Math.max(matches.length - 1, 0))
  const match = matches[i]
  // Mejoras · B7 — elegibilidad en playoffs (avisa, no bloquea)
  const { league } = useLeague()
  const eligibility = useEligibilityGuard(categoryId, league?.eligibility)
  const matchKey = match ? String(match.id) : ''

  // Bitácora guardada del partido (sobrevive a recargar la página o cambiar de celular).
  useEffect(() => {
    if (!matchKey) return
    let alive = true
    getPlaysByMatch(matchKey)
      .then(rows => {
        if (!alive) return
        const list = (rows || []) as MatchPlay[]
        setPlays(prev => ({ ...prev, [matchKey]: list }))
        const last = list[list.length - 1]
        if (last?.period === 2) setPeriod(prev => ({ ...prev, [matchKey]: prev[matchKey] ?? 2 }))
      })
      .catch(err => console.error(err))
    return () => { alive = false }
  }, [matchKey])

  // Estadísticas y asistencia guardadas del partido.
  useEffect(() => {
    if (!matchKey) return
    let alive = true
    Promise.all([getIndividualStatsByMatchId(matchKey), getAttendanceByMatchIds([matchKey])])
      .then(([statRows, attRows]) => {
        if (!alive) return
        const byPlayer: Record<string, StatRow> = {}
        ;(statRows || []).forEach(r => {
          const row = byPlayer[r.player_id] || (byPlayer[r.player_id] = {})
          ;ALL_STAT_KEYS.forEach(k => {
            row[k] = (row[k] || 0) + (Number(r[k]) || 0)
          })
        })
        const present: Record<string, boolean> = {}
        ;(attRows || []).forEach(r => { present[r.player_id] = !!r.present })
        setStats(prev => ({ ...prev, [matchKey]: byPlayer }))
        setAttendanceMap(prev => ({ ...prev, [matchKey]: present }))
      })
      .catch(err => console.error(err))
    return () => { alive = false }
  }, [matchKey])

  // Sanciones guardadas del partido.
  useEffect(() => {
    if (!matchKey) return
    let alive = true
    getSanctionsByMatchIds([matchKey])
      .then(rows => { if (alive) setSanctions(prev => ({ ...prev, [matchKey]: (rows || []) as Sanction[] })) })
      .catch(err => console.error(err))
    return () => { alive = false }
  }, [matchKey])

  if (!match) return <p className="empty-state">No hay partidos en esta jornada</p>

  const isFinished = match.status === 'Terminado'
  const isReview = match.status === 'Por aprobar'
  const isPostponed = match.status === 'Pospuesto'
  const live = !isPostponed && isMatchLive(match)
  const matchPlays = plays[matchKey] || []
  const currentPeriod = period[matchKey] ?? 1
  const locked = isFinished || busy || (isReferee && isReview)
  // Estadísticas: un Admin puede corregir aun con el partido terminado.
  const statsLocked = isReferee && (isFinished || isReview)
  const matchStats = stats[matchKey] || {}
  const matchAttendance = attendance[matchKey] || {}
  const teams: [Team, Team] = [match.local_team, match.visit_team]
  const activePrompt = prompt && prompt.matchKey === matchKey ? prompt : null

  const go = (to: number) => { setCurrent(to); setPrompt(null) }
  const setTab = (next: Tab) => {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev)
      if (next === 'marcador') params.delete('vista')
      else params.set('vista', next)
      return params
    }, { replace: true })
  }

  // ---- Disciplina ----
  const matchSanctions = sanctions[matchKey] || []

  async function addPlayerSanction({ player, kind, reason, note }: NewSanction) {
    const key = matchKey
    try {
      setDisciplineBusy(true)
      const row = await addSanction({ matchId: match.id, playerId: player.id, kind, reason, note: note.trim() || null, period: currentPeriod })
      const full = { ...row, player: { id: player.id, name: player.name, number: player.number } } as Sanction
      setSanctions(prev => ({ ...prev, [key]: [...(prev[key] || []), full] }))
      toast.success(`${player.name}: ${kind === 'expulsion' ? 'expulsión' : 'amonestación'} registrada`)
      return true
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo registrar la sanción')
      return false
    } finally {
      setDisciplineBusy(false)
    }
  }

  function removePlayerSanction(s: Sanction) {
    // B11: se quita al instante; se borra cuando se acaba la cuenta del aviso.
    const key = matchKey
    undoBar.remove({
      title: 'Sanción quitada',
      detail: s.player?.name,
      doneTitle: 'Listo, la sanción sigue registrada',
      hide: () => setSanctions(prev => ({ ...prev, [key]: (prev[key] || []).filter(x => x.id !== s.id) })),
      restore: () => setSanctions(prev => ({ ...prev, [key]: (prev[key] || []).some(x => x.id === s.id) ? prev[key] : [...(prev[key] || []), s] })),
      commit: () => removeSanction(s.id),
      failMessage: 'No se pudo quitar la sanción'
    })
  }

  async function saveNotes(text: string) {
    try {
      setDisciplineBusy(true)
      await setMatchNotes(match.id, text)
      onSync({ ...match, referee_notes: text.trim() || null })
      return true
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudieron guardar los comentarios')
      return false
    } finally {
      setDisciplineBusy(false)
    }
  }

  // ---- Asistencia ----
  async function markAttendance(player: FieldPlayer, team: Team, present: boolean, quiet = false) {
    trackAction('attendance') // Mejoras · E3 (una vez cada 10 min)
    const key = matchKey
    setAttendanceMap(prev => ({ ...prev, [key]: { ...(prev[key] || {}), [player.id]: present } }))
    try {
      await setAttendance(match.id, player.id, team.id, categoryId, present)
    } catch (err) {
      console.error(err)
      setAttendanceMap(prev => {
        const next = { ...(prev[key] || {}) }
        delete next[player.id]
        return { ...prev, [key]: next }
      })
      if (!quiet) toast.error('No se pudo guardar la asistencia')
    }
  }

  async function toggleAttendance(player: FieldPlayer, team: Team, present: boolean) {
    if (present && !(await eligibility.allow(match, player, team.id))) return
    setRosterBusy(`${player.id}:att`)
    await markAttendance(player, team, present)
    setRosterBusy(null)
  }

  async function markAll(team: Team, players: FieldPlayer[]) {
    setRosterBusy('all')
    const pending = players.filter(p => matchAttendance[p.id] !== true)
    const skipped = pending.filter(p => eligibility.check(match, p.id, team.id))
    const marked = pending.filter(p => !skipped.includes(p))
    const before = Object.fromEntries(marked.map(p => [p.id, matchAttendance[p.id]]))
    const key = matchKey
    await Promise.all(marked.map(p => markAttendance(p, team, true, true)))
    setRosterBusy(null)
    if (!marked.length) return
    // B11: Deshacer regresa a esos jugadores a como estaban.
    undoBar.done({
      title: `${team.name}: ${skipped.length ? 'presentes' : 'todos presentes'}`,
      detail: skipped.length
        ? `Menos ${skipped.length} no elegible${skipped.length === 1 ? '' : 's'} (márcalo${skipped.length === 1 ? '' : 's'} uno por uno)`
        : `${marked.length} jugador${marked.length === 1 ? '' : 'es'} marcado${marked.length === 1 ? '' : 's'}`,
      doneTitle: 'Listo, la asistencia quedó como estaba',
      revert: async () => {
        await Promise.all(marked.map(p => setAttendance(match.id, p.id, team.id, categoryId, false)))
        setAttendanceMap(prev => {
          const next = { ...(prev[key] || {}) }
          for (const p of marked) {
            if (before[p.id] === undefined) delete next[p.id]
            else next[p.id] = before[p.id]
          }
          return { ...prev, [key]: next }
        })
      }
    })
  }

  // ---- Estadísticas ----
  async function changeStat(player: FieldPlayer, team: Team, stat: StatKey, delta: 1 | -1) {
    const key = matchKey
    setRosterBusy(`${player.id}:${stat}`)
    try {
      await bumpStat(match.id, player.id, stat, delta)
      setStats(prev => {
        const byPlayer = prev[key] || {}
        const row = byPlayer[player.id] || {}
        return { ...prev, [key]: { ...byPlayer, [player.id]: { ...row, [stat]: Math.max(0, (row[stat] || 0) + delta) } } }
      })
      // Si suma una jugada, estuvo en el partido: se marca presente.
      if (delta > 0 && matchAttendance[player.id] === undefined) markAttendance(player, team, true, true)
      return true
    } catch (err) {
      console.error(err)
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar la estadística')
      return false
    } finally {
      setRosterBusy(null)
    }
  }

  // ---- Después de un TD: ¿quién anotó? ¿quién lanzó? ----
  async function credit(player: FieldPlayer, stat: StatKey) {
    if (!activePrompt) return
    const team = activePrompt.side === 'local' ? match.local_team : match.visit_team
    const ok = await changeStat(player, team, stat, 1)
    if (!ok) return
    const playId = activePrompt.playId
    if (playId != null) {
      setCredits(prev => ({ ...prev, [playId]: [...(prev[playId] || []), { playerId: player.id, stat }] }))
    }
    setPrompt(stat === 'touchdown' && statKeys.includes('touchdown_pass') ? { ...activePrompt, step: 'passer', scorerId: player.id } : null)
  }

  function applyScores(row: LiveRow) {
    onSync({
      ...match,
      local_score: row.local_points,
      away_score: row.visit_points,
      local_points: row.local_points,
      visit_points: row.visit_points,
      live_since: row.live_since ?? match.live_since
    })
  }

  async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    try {
      return await task()
    } catch (err) {
      console.error(err)
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar. Revisa tu señal e intenta de nuevo.')
      return undefined
    } finally {
      setBusy(false)
    }
  }

  async function score(side: Side, kind: PlayKind) {
    const row = await run(() => recordPlay(match.id, side, kind, currentPeriod) as Promise<LiveRow>)
    if (!row) return
    applyScores(row)
    setPlays(prev => ({
      ...prev,
      [matchKey]: [...(prev[matchKey] || []), {
        id: row.play_id,
        side,
        kind,
        points: kind === 'td' ? 6 : kind === 'pat1' ? 1 : 2,
        period: currentPeriod,
        local_after: row.local_points,
        visit_after: row.visit_points,
        created_at: new Date().toISOString()
      }]
    }))
    setBump(prev => ({ side, n: (prev?.n || 0) + 1 }))
    // Tras un TD se pregunta quién anotó y quién lanzó, solo si la liga usa esas estadísticas.
    const firstStep = statKeys.includes('touchdown') ? 'scorer' : statKeys.includes('touchdown_pass') ? 'passer' : null
    if (kind === 'td' && firstStep) setPrompt({ matchKey, side, playId: row.play_id, step: firstStep })
    else setPrompt(null)
  }

  async function undo() {
    const row = await run(() => undoLastPlay(match.id) as Promise<LiveRow>)
    if (!row) return
    applyScores(row)
    setPlays(prev => ({ ...prev, [matchKey]: (prev[matchKey] || []).filter(p => p.id !== row.play_id) }))
    setPrompt(null)
    // Si el TD deshecho ya tenía anotador/pasador, también se les resta.
    const undone = row.play_id != null ? credits[row.play_id] : undefined
    if (undone?.length) {
      const undoneSide = matchPlays.find(p => p.id === row.play_id)?.side
      const team = undoneSide === 'visit' ? match.visit_team : match.local_team
      for (const c of undone) {
        const player = getPlayers(team.id).find(p => p.id === c.playerId) || { id: c.playerId, name: '' }
        await changeStat(player, team, c.stat, -1)
      }
      setCredits(prev => {
        const next = { ...prev }
        delete next[row.play_id as number]
        return next
      })
    }
  }

  async function start() {
    const row = await run(() => startLive(match.id) as Promise<LiveRow>)
    if (row) {
      applyScores(row)
      toast.success('Partido en vivo: los aficionados ya ven el marcador')
    }
  }

  // ---- Mejoras · B3: no se puede jugar → pospuesto (lo reprograma el admin) ----
  async function confirmPostpone() {
    const ok = await run(async () => { await postponeMatch(match.id, postponeReason, postponeNote); return true })
    if (!ok) return
    onSync({ ...match, status: 'Pospuesto', postponed_reason: postponeReason, incident_note: postponeNote.trim() || null, live_since: null })
    setPostponeOpen(false)
    setPrompt(null)
    toast.success('Partido pospuesto: el admin lo verá en Pendientes por reprogramar')
  }

  async function undoPostpone() {
    const ok = await run(async () => { await unpostponeMatch(match.id); return true })
    if (ok) onSync({ ...match, status: 'Pendiente', postponed_reason: null, incident_note: null })
  }

  async function setStatus(status: string) {
    const previous = match
    const updated = { ...match, status }
    const ok = await run(async () => { await updateMatches([updated], userId); return true })
    if (!ok) return
    onSync(updated)
    // B11: Deshacer regresa el partido al estado anterior.
    const home = Number(match.local_score ?? 0)
    const away = Number(match.away_score ?? 0)
    const winner = home === away ? 'empate' : `ganó ${home > away ? match.local_team?.name : match.visit_team?.name}`
    undoBar.done({
      title: status === 'Pendiente' ? 'Partido reabierto' : status === 'Por aprobar' ? 'Enviado a aprobación' : 'Partido finalizado',
      detail: `${home}–${away} · ${winner}`,
      doneTitle: 'Listo, el partido quedó como estaba',
      revert: async () => {
        await updateMatches([previous], userId)
        onSync(previous)
      }
    })
  }

  const side = (key: Side, team: Team) => {
    const value = Number((key === 'local' ? match.local_score : match.away_score) ?? 0)
    const bumped = bump?.side === key
    return (
      <section className="fm-side" style={sideStyle(team)} aria-label={team.name}>
        <span className="fm-name">{team.name}</span>
        <output
          key={bumped ? `${key}-${bump.n}` : key}
          className={`fm-score ${bumped ? 'is-bump' : ''}`}
          aria-live="polite"
          aria-label={`${team.name}: ${value} puntos`}
        >
          {value}
        </output>
        <button type="button" className="fm-big" disabled={locked} onClick={() => score(key, 'td')}>
          TD +6
        </button>
        <div className="fm-small" role="group" aria-label={`Más jugadas de ${team.name}`}>
          {SMALL_PLAYS.map(p => (
            <button
              key={p.kind}
              type="button"
              disabled={locked}
              onClick={() => score(key, p.kind)}
              aria-label={`${PLAY_LABELS[p.kind]} para ${team.name}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>
    )
  }

  const stateLabel = live ? 'EN VIVO' : STATE_LABEL[match.status] || match.status

  return (
    <div className={`fm is-${statusClass(match.status)}${live ? ' is-live' : ''}${busy ? ' is-busy' : ''}`} aria-label="Modo cancha" aria-busy={busy}>
      <header className="fm-head">
        <span className="fm-state">
          <span className={`fm-state-dot ${live ? 'fs-live' : ''}`} aria-hidden="true" />
          {stateLabel}
        </span>
        <span className="fm-meta">
          {[match.field?.name, match.hour?.slice(0, 5)].filter(Boolean).join(' · ') || ' '}
        </span>
      </header>

      <nav className="fm-nav" aria-label="Partidos de la jornada">
        <button type="button" className="fm-nav-btn" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Partido anterior">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <div className="fm-dots">
          {matches.map((m, k) => (
            <button
              key={m.id}
              type="button"
              aria-current={k === i ? 'true' : undefined}
              aria-label={`Partido ${k + 1}: ${m.local_team.name} contra ${m.visit_team.name}${isMatchLive(m) ? ', en vivo' : ''}`}
              className={`fm-dot is-${statusClass(m.status)}${isMatchLive(m) ? ' is-live' : ''}`}
              onClick={() => go(k)}
            />
          ))}
        </div>
        <button type="button" className="fm-nav-btn" onClick={() => go(i + 1)} disabled={i === matches.length - 1} aria-label="Partido siguiente">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </nav>

      <div className="fm-tabs" role="tablist" aria-label="¿Qué quieres capturar?">
        {TABS.map(t => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={tab === t.key ? 'is-on' : ''}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.key === 'asistencia' && (
              <span className="fm-tab-count">
                {Object.values(matchAttendance).filter(Boolean).length}
              </span>
            )}
            {t.key === 'disciplina' && matchSanctions.length > 0 && (
              <span className="fm-tab-count is-alert">{matchSanctions.length}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'marcador' && isPostponed && (
        <section className="fm-postponed" aria-label="Partido pospuesto">
          <b>Pospuesto · {reasonLabel(match.postponed_reason) || 'sin motivo'}</b>
          {match.incident_note && <p>“{match.incident_note}”</p>}
          <p className="fm-hint">El admin le pondrá nueva fecha desde el Panel.</p>
          <button type="button" className="fm-end is-reopen" onClick={undoPostpone} disabled={busy}>Quitar pospuesto</button>
        </section>
      )}

      {tab === 'marcador' && !isPostponed && (
        <>
          {!isFinished && !isReview && (
            <div className="fm-live-bar">
              {live ? (
                <span className="fm-live-note"><span className="fs-live" aria-hidden="true" />Los aficionados ven este marcador en vivo</span>
              ) : (
                <button type="button" className="fm-start" onClick={start} disabled={busy}>
                  Iniciar partido en vivo
                </button>
              )}
              <div className="fm-period" role="group" aria-label="Tiempo">
                {([1, 2] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={currentPeriod === p}
                    className={currentPeriod === p ? 'is-on' : ''}
                    onClick={() => setPeriod(prev => ({ ...prev, [matchKey]: p }))}
                  >
                    {p === 1 ? '1er tiempo' : '2º tiempo'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div key={match.id} className="fm-board">
            {side('local', match.local_team)}
            {side('visit', match.visit_team)}
          </div>
          {activePrompt && (() => {
            const team = activePrompt.side === 'local' ? match.local_team : match.visit_team
            const scorer = activePrompt.step === 'passer'
            const stat: StatKey = scorer ? 'touchdown_pass' : 'touchdown'
            const players = orderByAttendance(getPlayers(team.id), matchAttendance)
              .filter(p => p.id !== activePrompt.scorerId && matchAttendance[p.id] !== false)
            return (
              <section className="fm-prompt" style={sideStyle(team)} aria-label={scorer ? '¿Quién lanzó el pase?' : '¿Quién anotó?'}>
                <div className="fm-prompt-head">
                  <b>{scorer ? '¿Quién lanzó el pase?' : `TD de ${team.name} · ¿quién anotó?`}</b>
                  <button type="button" className="fm-prompt-skip" onClick={() => setPrompt(null)}>
                    {scorer ? 'Fue carrera' : 'Omitir'}
                  </button>
                </div>
                {players.length === 0 ? (
                  <p className="fm-prompt-empty">Sin jugadores en el roster</p>
                ) : (
                  <div className="fm-prompt-grid">
                    {players.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={rosterBusy !== null}
                        onClick={() => credit(p, stat)}
                        aria-label={`${p.name}, ${statLabels[stat]}`}
                      >
                        <span className="fm-prompt-num">{p.number ?? '–'}</span>
                        <span className="fm-prompt-name">{p.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )
          })()}
          <button type="button" className="fm-undo" onClick={undo} disabled={!matchPlays.length || locked}>
            ↶ Deshacer última jugada
          </button>

          {matchPlays.length > 0 && (
            <section className="fm-log" aria-label="Jugadas">
              <span className="fm-log-title">Jugadas · {matchPlays.length}</span>
              {[...matchPlays].reverse().slice(0, 6).map(p => {
                const team = p.side === 'local' ? match.local_team : match.visit_team
                return (
                  <div key={p.id} className="fm-ev" style={sideStyle(team)}>
                    <span className="fm-ev-dot" aria-hidden="true" />
                    <span className="fm-ev-text">{team.name} · {PLAY_LABELS[p.kind]}</span>
                    <span className="fm-ev-score">{p.local_after}–{p.visit_after}</span>
                    <span className="fm-ev-time">{timeOf(p.created_at)}</span>
                  </div>
                )
              })}
            </section>
          )}
        </>
      )}

      {tab === 'estadisticas' && (
        <FieldStatsPanel
          key={match.id}
          teams={teams}
          playersFor={getPlayers}
          stats={matchStats}
          attendance={matchAttendance}
          labels={statLabels}
          short={statShort}
          statKeys={statKeys}
          busyKey={rosterBusy}
          disabled={statsLocked}
          onBump={changeStat}
        />
      )}

      {tab === 'asistencia' && (
        <FieldAttendancePanel
          key={match.id}
          teams={teams}
          playersFor={getPlayers}
          attendance={matchAttendance}
          busyKey={rosterBusy}
          flagFor={(playerId, teamId) => { const e = eligibility.check(match, playerId, teamId); return e ? shortIneligible(e) : null }}
          onSet={toggleAttendance}
          onMarkAll={markAll}
        />
      )}

      {tab === 'disciplina' && (
        <FieldDisciplinePanel
          key={match.id}
          teams={teams}
          playersFor={getPlayers}
          attendance={matchAttendance}
          sanctions={matchSanctions}
          notes={match.referee_notes || ''}
          disabled={statsLocked}
          busy={disciplineBusy}
          onAdd={addPlayerSanction}
          onRemove={removePlayerSanction}
          onSaveNotes={saveNotes}
        />
      )}

      {tab === 'marcador' && !isPostponed && !isFinished && !isReview && (
        <button type="button" className="fm-postpone-btn" onClick={() => setPostponeOpen(true)} disabled={busy}>
          No se puede jugar · Posponer
        </button>
      )}

      {postponeOpen && (
        <div className="fm-sheet-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) setPostponeOpen(false) }}>
          <section className="fm-sheet" role="dialog" aria-modal="true" aria-labelledby="fm-sheet-title">
            <span className="fm-sheet-handle" aria-hidden="true" />
            <div>
              <h3 id="fm-sheet-title" className="fm-sheet-title">Posponer partido</h3>
              <p className="fm-hint" style={{ textAlign: 'left' }}>{match.local_team.name} vs {match.visit_team.name} · el admin le pondrá nueva fecha</p>
            </div>
            <div className="fm-sheet-reasons" role="group" aria-label="Motivo">
              {POSTPONE_REASONS.filter(r => r.value !== 'festivo').map(r => (
                <button key={r.value} type="button" aria-pressed={postponeReason === r.value} className={postponeReason === r.value ? 'is-on' : ''} onClick={() => setPostponeReason(r.value)}>
                  {r.label}
                </button>
              ))}
            </div>
            <label className="fm-sheet-note">
              <span>Comentarios del árbitro</span>
              <textarea rows={3} maxLength={500} value={postponeNote} onChange={e => setPostponeNote(e.target.value)} placeholder="Ej. Tormenta eléctrica a las 19:50. Ambos capitanes de acuerdo." />
            </label>
            <p className="fm-hint" style={{ textAlign: 'left' }}>Se guarda al instante. Si ya hay marcador, queda en la nota.</p>
            <div className="fm-sheet-actions">
              <button type="button" className="fm-end is-reopen" onClick={() => setPostponeOpen(false)} disabled={busy}>Cancelar</button>
              <button type="button" className="fm-end is-postpone" onClick={confirmPostpone} disabled={busy}>Marcar como pospuesto</button>
            </div>
          </section>
        </div>
      )}

      {isPostponed ? null : isFinished ? (
        !isReferee && (
          <button type="button" className="fm-end is-reopen" onClick={() => setStatus('Pendiente')} disabled={busy}>
            Reabrir partido
          </button>
        )
      ) : isReview ? (
        isReferee ? (
          <p className="fm-hint">Enviado. Un administrador debe aprobar el resultado.</p>
        ) : (
          <button type="button" className="fm-end" onClick={() => setStatus('Terminado')} disabled={busy}>
            Aprobar resultado
          </button>
        )
      ) : (
        <button type="button" className="fm-end" onClick={() => setStatus(isReferee ? 'Por aprobar' : 'Terminado')} disabled={busy}>
          {isReferee ? 'Enviar resultado' : 'Terminar partido'}
        </button>
      )}
    </div>
  )
}

export default FieldModeMatch
