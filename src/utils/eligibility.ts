// Mejoras · B7 — Elegibilidad para playoffs.
// Reglas que cada liga prende o apaga (League.eligibility):
//  * minGames:   haber jugado (asistencia) N partidos de temporada regular.
//  * deadline:   haberse dado de alta en el roster a más tardar en una fecha.
//  * suspension: una expulsión suspende los siguientes N partidos del equipo
//                (el admin la puede perdonar).
// No bloquea nada: la app avisa y pide confirmar.
import { countsForStandings, isPlayoffStage, isScrimmage } from './matchStages'
import { disciplineByPlayer } from './discipline'
import type { Sanction } from './discipline'
import { shortPlayDate } from './reschedule'

export type EligibilityRules = {
  minGames: { on: boolean; n: number }
  deadline: { on: boolean; date: string | null }
  suspension: { on: boolean; n: number }
}

export const DEFAULT_RULES: EligibilityRules = {
  minGames: { on: false, n: 3 },
  deadline: { on: false, date: null },
  suspension: { on: false, n: 1 }
}

type Id = number | string

export type EligMatch = {
  id: Id
  date?: string | null
  hour?: string | null
  type?: string | null
  status?: string | null
  local_team_id?: Id | null
  visit_team_id?: Id | null
}
export type EligAttendance = { match_id: Id; player_id: Id; present?: boolean | null }
export type EligPlayer = { id: Id; name?: string; created_at?: string | null }

export type EligStatus = 'ok' | 'risk' | 'out'

export type PlayerEligibility = {
  status: EligStatus
  /** Frases cortas de por qué no cumple ("3 de 4 partidos", "suspendido"). */
  reasons: string[]
  played: number
  needed: number
  /** Partidos de temporada regular que le quedan a su equipo. */
  remaining: number
  late: boolean
  /** Suspensión vigente (la expulsión que la causó y partidos que faltan). */
  suspension: { matchId: Id; left: number } | null
}

const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

export function normalizeRules(raw: unknown): EligibilityRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown> | undefined>
  const date = typeof r.deadline?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.deadline.date) ? r.deadline.date : null
  return {
    minGames: { on: !!r.minGames?.on, n: clampInt(r.minGames?.n, 1, 50, DEFAULT_RULES.minGames.n) },
    deadline: { on: !!r.deadline?.on && !!date, date },
    suspension: { on: !!r.suspension?.on, n: clampInt(r.suspension?.n, 1, 10, DEFAULT_RULES.suspension.n) }
  }
}

export const hasAnyRule = (r: EligibilityRules) => r.minGames.on || r.deadline.on || r.suspension.on

const same = (a: Id | null | undefined, b: Id | null | undefined) => a != null && b != null && String(a) === String(b)
const plays = (m: EligMatch, teamId: Id) => same(m.local_team_id, teamId) || same(m.visit_team_id, teamId)
const when = (m: EligMatch) => `${m.date || '9999-12-31'} ${(m.hour || '23:59').slice(0, 5)}`

/** Fecha (AAAA-MM-DD) en hora de México. */
export function localDay(iso: string) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
}

/** Partidos donde cada jugador fue expulsado (directa o por 2 amonestaciones). */
export function expulsionsByPlayer(sanctions: Pick<Sanction, 'match_id' | 'player_id' | 'kind'>[]) {
  const byMatch = new Map<string, Sanction[]>()
  sanctions.forEach(s => {
    const k = String(s.match_id)
    byMatch.set(k, [...(byMatch.get(k) || []), s as Sanction])
  })
  const out = new Map<string, string[]>()
  byMatch.forEach((list, matchId) => {
    Object.entries(disciplineByPlayer(list)).forEach(([playerId, d]) => {
      if (d.expelled) out.set(playerId, [...(out.get(playerId) || []), matchId])
    })
  })
  return out
}

export type EligContext = {
  rules: EligibilityRules
  matches: EligMatch[]
  attendance: EligAttendance[]
  /** playerId → ids de partidos donde lo expulsaron */
  expulsions: Map<string, string[]>
  /** `${matchId}:${playerId}` perdonados */
  pardons: Set<string>
}

/**
 * Elegibilidad de un jugador. Sin `forMatchId` es el estado "para los
 * playoffs" (lista); con `forMatchId` es para ESE partido (al capturar):
 * ahí ya no hay "en riesgo", o cumple o no.
 */
export function evaluatePlayer(ctx: EligContext, player: EligPlayer, teamId: Id, forMatchId?: Id): PlayerEligibility {
  const { rules } = ctx
  const reasons: string[] = []
  let status: EligStatus = 'ok'
  const worse = (s: EligStatus) => { if (s === 'out' || (s === 'risk' && status === 'ok')) status = s }

  const teamMatches = ctx.matches.filter(m => plays(m, teamId)).sort((a, b) => when(a).localeCompare(when(b)))
  const regular = teamMatches.filter(m => countsForStandings(m.type))

  // 1) Mínimo de partidos
  const presentIn = new Set(ctx.attendance.filter(a => same(a.player_id, player.id) && a.present === true).map(a => String(a.match_id)))
  const played = regular.filter(m => m.status === 'Terminado' && presentIn.has(String(m.id))).length
  const remaining = regular.filter(m => m.status !== 'Terminado').length
  const needed = rules.minGames.on ? rules.minGames.n : 0
  if (rules.minGames.on && played < needed) {
    const canStill = forMatchId == null && played + remaining >= needed
    const missing = needed - played
    reasons.push(canStill ? `le falta${missing === 1 ? '' : 'n'} ${missing}` : `${played} de ${needed} partidos`)
    worse(canStill ? 'risk' : 'out')
  }

  // 2) Fecha límite de registro
  const late = !!(rules.deadline.on && rules.deadline.date && player.created_at && localDay(player.created_at) > rules.deadline.date)
  if (late) { reasons.push('alta después de la fecha límite'); worse('out') }

  // 3) Suspensión por expulsión
  let suspension: PlayerEligibility['suspension'] = null
  if (rules.suspension.on) {
    const counted = teamMatches.filter(m => !isScrimmage(m.type) && m.status !== 'Pospuesto')
    for (const expMatch of ctx.expulsions.get(String(player.id)) || []) {
      if (ctx.pardons.has(`${expMatch}:${player.id}`)) continue
      const at = counted.findIndex(m => same(m.id, expMatch))
      if (at < 0) continue
      const after = counted.slice(at + 1)
      let left = 0
      if (forMatchId != null) {
        const idx = after.findIndex(m => same(m.id, forMatchId))
        if (idx >= 0 && idx < rules.suspension.n) left = rules.suspension.n - idx
      } else {
        const served = after.filter(m => m.status === 'Terminado').length
        left = Math.max(0, rules.suspension.n - served)
      }
      if (left > 0 && (!suspension || left > suspension.left)) suspension = { matchId: expMatch, left }
    }
    if (suspension) { reasons.push('suspendido'); worse('out') }
  }

  return { status, reasons, played, needed, remaining, late, suspension }
}

/** Para capturar: ¿este partido es de playoffs? (solo ahí se avisa) */
export const checksMatch = (m: Pick<EligMatch, 'type'>) => isPlayoffStage(m.type)

export const STATUS_LABEL: Record<EligStatus, string> = { ok: 'Elegible', risk: 'En riesgo', out: 'No elegible' }

/** "4 partidos mínimo · alta hasta el 15 mar · sin suspensión (1)" */
export function rulesSummary(r: EligibilityRules) {
  return [
    r.minGames.on && `${r.minGames.n} partido${r.minGames.n === 1 ? '' : 's'} mínimo`,
    r.deadline.on && r.deadline.date && `alta hasta el ${shortPlayDate(r.deadline.date)}`,
    r.suspension.on && `sin suspensión (${r.suspension.n})`
  ].filter(Boolean).join(' · ')
}
