// Mejoras · E3 — Analítica propia. Funciones puras (sin red ni navegador)
// para clasificar cada visita: de dónde llegó, en qué dispositivo, qué
// página es y, en el admin, qué función se usó.

export type Source = 'whatsapp' | 'instagram' | 'facebook' | 'google' | 'x' | 'tiktok' | 'directo' | 'otro'
export type Device = 'celular' | 'tableta' | 'computadora'
export type TrackRole = 'fan' | 'admin' | 'referee' | 'coach' | 'photographer' | 'superadmin'

export const SOURCE_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', google: 'Google',
  x: 'X (Twitter)', tiktok: 'TikTok', directo: 'Directo', otro: 'Otro'
}
export const DEVICE_LABEL: Record<string, string> = { celular: 'Celular', tableta: 'Tableta', computadora: 'Computadora', otro: 'Otro' }
export const ROLE_TRACK_LABEL: Record<string, string> = {
  admin: 'Admins', superadmin: 'SuperAdmin', referee: 'Árbitros', coach: 'Coaches', photographer: 'Fotógrafos', fan: 'Aficionados'
}

const SOURCE_PATTERNS: [Source, RegExp][] = [
  ['whatsapp', /whatsapp|(^|\.)wa\.me$/],
  ['instagram', /instagram|(^|\.)ig\.me$/],
  ['facebook', /facebook|(^|\.)fb\.(com|me)$|messenger/],
  ['google', /(^|\.)google\.|googleapis|android-app:\/\/com\.google/],
  ['x', /(^|\.)t\.co$|twitter|(^|\.)x\.com$/],
  ['tiktok', /tiktok/]
]

/** De dónde llegó: primero ?utm_source / ?ref, luego quién lo mandó (referrer). */
export function classifySource(referrer: string, search: string, ownHost: string): Source {
  const params = new URLSearchParams(search)
  const tag = (params.get('utm_source') || params.get('ref') || '').toLowerCase().trim()
  if (tag) {
    for (const [source, re] of SOURCE_PATTERNS) if (re.test(tag) || tag === source) return source
    if (tag === 'wa' || tag === 'ig' || tag === 'fb') return ({ wa: 'whatsapp', ig: 'instagram', fb: 'facebook' } as const)[tag]
    return 'otro'
  }
  if (!referrer) return 'directo'
  let host = ''
  try { host = new URL(referrer).hostname.toLowerCase() } catch { return 'otro' }
  if (!host || host === ownHost.toLowerCase()) return 'directo'
  for (const [source, re] of SOURCE_PATTERNS) if (re.test(host)) return source
  return 'otro'
}

export function classifyDevice(userAgent: string): Device {
  const ua = userAgent || ''
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return 'tableta'
  if (/Mobi|iPhone|iPod|Android|BlackBerry|Opera Mini|IEMobile/i.test(ua)) return 'celular'
  return 'computadora'
}

export function isBot(userAgent: string) {
  return /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp\/|embedly|vercel-screenshot/i.test(userAgent || '')
}

export function roleForTracking(role?: string | null): TrackRole {
  switch (role) {
    case 'SuperAdmin': return 'superadmin'
    case 'Admin': return 'admin'
    case 'Referi': return 'referee'
    case 'Coach': return 'coach'
    case 'Fotografo': return 'photographer'
    default: return 'fan'
  }
}

// Funciones del admin que se cuentan (key → nombre en el tablero).
// Las de ruta se cuentan al entrar a esa pantalla; las demás, al usarlas.
export const FEATURES: { key: string; label: string; route?: string }[] = [
  { key: 'field_mode', label: 'Capturar en modo cancha', route: 'cancha' },
  { key: 'capture', label: 'Capturar resultados', route: 'editar' },
  { key: 'attendance', label: 'Marcar asistencia' },
  { key: 'share_image', label: 'Imágenes para redes' },
  { key: 'my_team', label: 'Roster de mi equipo', route: 'mi-equipo' },
  { key: 'matchdays', label: 'Jornadas', route: 'jornadas' },
  { key: 'create_matchday', label: 'Crear jornada', route: 'crear' },
  { key: 'teams', label: 'Equipos y rosters', route: 'equipos' },
  { key: 'import_excel', label: 'Importar desde Excel' },
  { key: 'tournament', label: 'Asistente de torneo', route: 'torneo' },
  { key: 'eligibility', label: 'Elegibilidad para playoffs' },
  { key: 'season', label: 'Gestor de temporada', route: 'gestor' },
  { key: 'config', label: 'Configuración', route: 'configuracion' },
  { key: 'users', label: 'Usuarios', route: 'usuarios' },
  { key: 'venues', label: 'Sedes', route: 'sedes' },
  { key: 'activity', label: 'Actividad', route: 'actividad' },
  { key: 'registrations', label: 'Inscripciones', route: 'inscripciones' },
  { key: 'panel', label: 'Panel', route: '' }
]

export const PAGE_LABEL: Record<string, string> = {
  inicio: 'Inicio', tabla: 'Tabla de posiciones', calendario: 'Calendario', resultados: 'Resultados',
  partido: 'Partido', equipos: 'Equipos', equipo: 'Perfil de equipo', jugador: 'Perfil de jugador',
  estadisticas: 'Estadísticas', playoffs: 'Playoffs', fotos: 'Fotos', historia: 'Historia',
  quiniela: 'Quiniela', comparar: 'Comparador', reglamento: 'Reglamento',
  inscripcion: 'Inscripción de equipos', unirme: 'Registro de jugadores', otra: 'Otra'
}

export type PageHit =
  | { kind: 'view'; page: string; entity_type?: 'match' | 'team' | 'player'; entity_id?: number }
  | { kind: 'action'; page: string }
  | null

/**
 * Qué se cuenta para una ruta dentro de la liga ("/tabla", "/partido/12",
 * "/admin/cancha"…). null = no se cuenta (p. ej. la propia analítica).
 */
export function hitForPath(subpath: string): PageHit {
  const parts = subpath.split('?')[0].split('/').filter(Boolean)
  if (parts[0] === 'admin') {
    const route = parts[1] || ''
    if (route === 'analitica') return null
    const feature = FEATURES.find(f => f.route === route)
    return feature ? { kind: 'action', page: feature.key } : null
  }
  const [first = '', second] = parts
  const id = second && /^\d+$/.test(second) ? Number(second) : undefined
  switch (first) {
    case '': return { kind: 'view', page: 'inicio' }
    case 'results': return { kind: 'view', page: 'resultados' }
    case 'partido': return id ? { kind: 'view', page: 'partido', entity_type: 'match', entity_id: id } : { kind: 'view', page: 'partido' }
    case 'equipos': return id ? { kind: 'view', page: 'equipo', entity_type: 'team', entity_id: id } : { kind: 'view', page: 'equipos' }
    case 'jugadores': return id ? { kind: 'view', page: 'jugador', entity_type: 'player', entity_id: id } : { kind: 'view', page: 'otra' }
    default: return { kind: 'view', page: PAGE_LABEL[first] ? first : 'otra' }
  }
}

/** Cambio porcentual redondeado; null si no hay base para comparar. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 100)
}
