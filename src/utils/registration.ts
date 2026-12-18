import { normalizeName } from './teamImport'

// Mejoras · B9 — Inscripción en línea: tipos, textos y avisos (sin React).

export type RegStatus = 'draft' | 'pending' | 'changes' | 'waitlist' | 'approved' | 'rejected'
export type RegFields = { number?: boolean; position?: boolean; birthdate?: boolean; phone?: boolean }

export type RegPlayer = {
  id: string
  name: string
  number: number | null
  position: string | null
  birthdate?: string | null
  phone?: string | null
  is_captain: boolean
  self_registered: boolean
  created_at: string
}

export type Registration = {
  id: string
  league_id: number
  league_name: string
  season_id: number
  season_name: string
  category_id: number
  category_name: string
  team_name: string
  primary_color: string | null
  secondary_color: string | null
  captain_name: string
  captain_phone: string | null
  captain_email: string | null
  join_code: string
  status: RegStatus
  admin_message: string | null
  paid: boolean
  rules_accepted_at: string | null
  team_id: number | null
  created_at: string
  submitted_at: string | null
  decided_at: string | null
  season_open: boolean
  min_players: number
  max_players: number
  self_join: boolean
  fields: RegFields
  slots: number | null
  taken: number
  players: RegPlayer[]
}

export type RegCategory = { id: number; name: string; slots: number | null; taken: number }

export type RegInfo =
  | { open: false }
  | {
      open: true
      season_id: number
      season_name: string
      closes: string | null
      min_players: number
      max_players: number
      rules: string | null
      self_join: boolean
      fields: RegFields
      categories: RegCategory[]
    }

export const STATUS_LABEL: Record<RegStatus, string> = {
  draft: 'Sin enviar',
  pending: 'Por revisar',
  changes: 'Pidió cambios',
  waitlist: 'Lista de espera',
  approved: 'Aprobado',
  rejected: 'Rechazado'
}

export const DEFAULT_FIELDS: Required<RegFields> = { number: true, position: true, birthdate: false, phone: false }

export const POSITIONS = ['QB', 'C', 'WR', 'RB', 'CB', 'S', 'LB', 'R'] as const

export function fieldsOf(f?: RegFields | null): Required<RegFields> {
  return { ...DEFAULT_FIELDS, ...(f || {}) }
}

/** ¿Ya no quedan lugares? (sin límite = nunca se llena). */
export function isFull(c: { slots: number | null; taken: number }) {
  return c.slots != null && c.taken >= c.slots
}

export function spotsLabel(c: { slots: number | null; taken: number }) {
  if (c.slots == null) return 'Sin límite'
  const left = c.slots - c.taken
  if (left <= 0) return 'Llena · lista de espera'
  return left === 1 ? '1 lugar' : `${left} lugares`
}

export function isEditable(status: RegStatus) {
  return status !== 'approved' && status !== 'rejected'
}

// --- Sesión del capitán (en este celular) -------------------------------
export type RegSession = { id: string; token: string }

const KEY = (leagueId: number | string) => `fs_reg:${leagueId}`

export function loadRegSessions(leagueId: number | string): RegSession[] {
  try {
    const raw = localStorage.getItem(KEY(leagueId))
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter(s => s && typeof s.id === 'string' && typeof s.token === 'string') : []
  } catch {
    return []
  }
}

export function saveRegSession(leagueId: number | string, session: RegSession) {
  try {
    const list = loadRegSessions(leagueId).filter(s => s.id !== session.id)
    localStorage.setItem(KEY(leagueId), JSON.stringify([session, ...list].slice(0, 10)))
  } catch { /* sin almacenamiento: el enlace sigue funcionando */ }
}

/** El enlace del capitán lleva la llave en el "#" (no viaja al servidor). */
export function sessionFromHash(hash: string): RegSession | null {
  const m = /^#?([0-9a-f-]{36})\.([0-9a-f]{40,80})$/i.exec(hash.trim())
  return m ? { id: m[1], token: m[2] } : null
}

export function sessionHash(s: RegSession) {
  return `#${s.id}.${s.token}`
}

// --- Avisos para el admin y el capitán -------------------------------------
/** Números que se repiten en el roster: número → nombres. */
export function duplicateNumbers(players: Pick<RegPlayer, 'name' | 'number'>[]) {
  const by = new Map<number, string[]>()
  for (const p of players) {
    if (p.number == null) continue
    by.set(p.number, [...(by.get(p.number) || []), p.name])
  }
  return [...by.entries()].filter(([, names]) => names.length > 1).map(([number, names]) => ({ number, names }))
}

/** Quita palabras de relleno para comparar nombres de equipo ("Halcones FC" ≈ "Halcones"). */
export function teamKey(name: string) {
  return normalizeName(name)
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(' ')
    .filter(w => w && !['fc', 'club', 'equipo', 'team', 'los', 'las', 'el', 'la', 'de', 'del'].includes(w))
    .join(' ')
    .replace(/\s+\d+(\s|$)/g, ' ')
    .trim()
}

export function similarTeams(name: string, others: { id: number | string; name: string }[]) {
  const key = teamKey(name)
  if (!key) return []
  return others.filter(o => {
    const k = teamKey(o.name)
    return !!k && (k === key || (Math.min(k.length, key.length) >= 4 && (k.includes(key) || key.includes(k))))
  })
}

type OtherRoster = { teamName: string; players: { name: string }[] }

/** Jugadores que ya están en otro equipo de la misma categoría. */
export function playersElsewhere(players: Pick<RegPlayer, 'id' | 'name'>[], rosters: OtherRoster[]) {
  const where = new Map<string, string>()
  for (const r of rosters) for (const p of r.players) {
    const k = normalizeName(p.name || '')
    if (k && !where.has(k)) where.set(k, r.teamName)
  }
  const out: { id: string; name: string; teamName: string }[] = []
  for (const p of players) {
    const team = where.get(normalizeName(p.name))
    if (team) out.push({ id: p.id, name: p.name, teamName: team })
  }
  return out
}

/** "31 ene" con la fecha local (YYYY-MM-DD). */
export function shortDate(iso: string | null | undefined) {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return ''
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')
}

export function whenLabel(iso: string | null | undefined, now: number) {
  if (!iso) return ''
  const diff = now - new Date(iso).getTime()
  const h = Math.floor(diff / 3_600_000)
  if (h < 1) return 'hace un momento'
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  return d === 1 ? 'ayer' : `hace ${d} días`
}

// --- Formulario de jugador ------------------------------------------------
export type PlayerDraft = { id?: string; name: string; number: string; position: string; birthdate: string; phone: string }
export const EMPTY_PLAYER: PlayerDraft = { name: '', number: '', position: '', birthdate: '', phone: '' }

export function draftFromPlayer(p: RegPlayer): PlayerDraft {
  return { id: p.id, name: p.name, number: p.number == null ? '' : String(p.number), position: p.position || '', birthdate: p.birthdate || '', phone: p.phone || '' }
}

export function toPlayerPayload(p: PlayerDraft) {
  return { id: p.id, name: p.name.trim(), number: p.number, position: p.position, birthdate: p.birthdate || null, phone: p.phone.trim() || null }
}
