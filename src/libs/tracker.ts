import { classifyDevice, classifySource, hitForPath, isBot } from '../utils/analytics'
import type { TrackRole } from '../utils/analytics'

// Mejoras · E3 — Medidor propio. Junta eventos en memoria y los manda en
// grupo (cada 15 s, al juntar 20, o al ocultar/cerrar la pestaña) a la
// función track_events de Supabase. Sin cookies: solo un número al azar
// por navegador (localStorage) y otro por visita (sessionStorage).
// No mide nada si el navegador pide "No rastrear", si es un robot o en
// desarrollo (salvo VITE_ANALYTICS_DEV=1).

type Event = {
  league_id: number
  kind: 'view' | 'action' | 'live'
  page: string
  entity_type?: string
  entity_id?: number
  visitor: string
  session: string
  source: string
  device: string
  role: TrackRole
  at: string
}

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const FLUSH_MS = 15000
const MAX_BATCH = 20
/** La misma función, en la misma visita, se cuenta una vez cada 10 minutos. */
const ACTION_DEDUPE_MS = 10 * 60 * 1000

const queue: Event[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let listening = false
const context: { leagueId: number | null; role: TrackRole } = { leagueId: null, role: 'fan' }
const lastAction = new Map<string, number>()

function randomId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
}

function stored(storage: Storage | undefined, key: string, make: () => string) {
  try {
    const found = storage?.getItem(key)
    if (found) return found
    const value = make()
    storage?.setItem(key, value)
    return value
  } catch {
    return make()
  }
}

let enabledCache: boolean | null = null
export function trackingEnabled() {
  if (enabledCache != null) return enabledCache
  if (typeof window === 'undefined' || !URL_BASE || !ANON) return (enabledCache = false)
  if (import.meta.env.DEV && import.meta.env.VITE_ANALYTICS_DEV !== '1') return (enabledCache = false)
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  if (nav.doNotTrack === '1' || nav.globalPrivacyControl === true) return (enabledCache = false)
  if (isBot(nav.userAgent)) return (enabledCache = false)
  return (enabledCache = true)
}

function base() {
  const visitor = stored(window.localStorage, 'fs_vid', randomId)
  const session = stored(window.sessionStorage, 'fs_sid', randomId)
  const source = stored(window.sessionStorage, 'fs_src', () => classifySource(document.referrer, window.location.search, window.location.hostname))
  return { visitor, session, source, device: classifyDevice(navigator.userAgent) }
}

function push(event: Omit<Event, 'visitor' | 'session' | 'source' | 'device' | 'role' | 'at'>) {
  if (!trackingEnabled()) return
  queue.push({ ...base(), role: context.role, at: new Date().toISOString(), ...event })
  listen()
  if (queue.length >= MAX_BATCH) flush()
  else if (!timer) timer = setTimeout(flush, FLUSH_MS)
}

export function flush() {
  if (timer) { clearTimeout(timer); timer = null }
  if (!queue.length || !URL_BASE || !ANON) return
  const batch = queue.splice(0, 50)
  // keepalive: el envío termina aunque se esté cerrando la pestaña.
  fetch(`${URL_BASE}/rest/v1/rpc/track_events`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: `Bearer ${ANON}` },
    body: JSON.stringify({ p_events: batch })
  }).catch(() => { /* la analítica nunca debe romper la app */ })
  if (queue.length) flush()
}

function listen() {
  if (listening) return
  listening = true
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
  window.addEventListener('pagehide', flush)
}

/** Liga y rol de quien navega (lo pone el layout de la liga). */
export function setTrackingContext(leagueId: number | null, role: TrackRole) {
  context.leagueId = leagueId
  context.role = role
}

/** Una visita a una ruta de la liga ("/tabla", "/admin/cancha"…). */
export function trackPath(subpath: string) {
  if (!context.leagueId) return
  const hit = hitForPath(subpath)
  if (!hit) return
  if (hit.kind === 'action') trackAction(hit.page)
  else push({ league_id: context.leagueId, ...hit })
}

/** Una función del admin que se usó (se cuenta una vez cada 10 min por visita). */
export function trackAction(feature: string) {
  if (!context.leagueId) return
  const key = `${context.leagueId}:${feature}`
  const now = Date.now()
  if (now - (lastAction.get(key) || 0) < ACTION_DEDUPE_MS) return
  lastAction.set(key, now)
  push({ league_id: context.leagueId, kind: 'action', page: feature })
}

/** "Sigo viendo este partido en vivo" (cada 5 min mientras la pestaña está visible). */
export function trackLive(matchId: number) {
  if (!context.leagueId) return
  push({ league_id: context.leagueId, kind: 'live', page: 'partido', entity_type: 'match', entity_id: matchId })
}

export const LIVE_HEARTBEAT_MS = 5 * 60 * 1000
