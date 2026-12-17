// Mejoras · A4 — Vista previa al compartir enlaces.
// Lo comparten middleware.ts (título/descripción para WhatsApp, Facebook,
// iMessage, Telegram…) y api/og.ts (la imagen). Los archivos de api/ que
// empiezan con "_" no se publican como funciones.
//
// Lee de Supabase con la llave anónima: solo datos que el sitio ya muestra
// en público. Necesita en Vercel las mismas variables que el sitio:
// VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.

export const SITE_URL = 'https://flag-stats.com'

// Lectores de vista previa de redes y mensajería. Google NO va aquí: él sí
// ejecuta la app y debe ver la página completa.
const PREVIEW_BOTS = /facebookexternalhit|facebot|whatsapp|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|pinterest|skypeuripreview|redditbot|embedly|vkshare|iframely|applebot|mastodon|bluesky|snapchat|line-poker|kakaotalk/i

export function isPreviewBot(userAgent: string | null) {
  return !!userAgent && PREVIEW_BOTS.test(userAgent)
}

// Primeros segmentos que no son una liga.
export const RESERVED = new Set(['', 'api', 'assets', 'icons', 'nosotros', 'privacidad', 'contacto', '_ui', 'index.html'])

export const SECTION_TITLES: Record<string, string> = {
  calendario: 'Calendario',
  results: 'Resultados',
  tabla: 'Tabla de posiciones',
  estadisticas: 'Estadísticas',
  playoffs: 'Playoffs',
  equipos: 'Equipos',
  fotos: 'Fotos',
  reglamento: 'Reglamento'
}

const CATEGORY_LABELS: Record<string, string> = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil', mixto: 'Mixto' }

function env(name: string) {
  return (typeof process !== 'undefined' && process.env?.[name]) || ''
}

async function rest<T>(path: string): Promise<T | null> {
  const base = env('VITE_SUPABASE_URL')
  const key = env('VITE_SUPABASE_ANON_KEY')
  if (!base || !key) return null
  try {
    const res = await fetch(`${base}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!res.ok) return null
    const rows = await res.json()
    return Array.isArray(rows) ? (rows[0] ?? null) : rows
  } catch {
    return null
  }
}

async function restList<T>(path: string): Promise<T[]> {
  const base = env('VITE_SUPABASE_URL')
  const key = env('VITE_SUPABASE_ANON_KEY')
  if (!base || !key) return []
  try {
    const res = await fetch(`${base}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    return res.ok ? await res.json() : []
  } catch {
    return []
  }
}

const isId = (v: string | null | undefined) => !!v && /^\d+$/.test(v)

export type LeagueRow = { id: number; name: string; slug: string; primary_color: string | null; theme?: Record<string, unknown> | null }
type TeamRef = { name: string; primary_color: string | null }
export type MatchRow = {
  id: number; date: string | null; hour: string | null; status: string | null; type: string | null
  local_points: number | null; visit_points: number | null
  local_team: TeamRef | null; visit_team: TeamRef | null
  branch: { name: string } | null; field: { name: string } | null
}
export type TeamRow = { id: number; name: string; primary_color: string | null; category: { type: string } | null }
export type PlayerRow = {
  id: number; name: string; number: number | string | null; position: string | null; active: boolean | null
  team: { name: string; primary_color: string | null; category: { type: string } | null } | null
}

export function getLeague(slug: string) {
  return rest<LeagueRow>(`League?slug=eq.${encodeURIComponent(slug)}&active=eq.true&select=*&limit=1`)
}

export function getMatch(id: string) {
  if (!isId(id)) return Promise.resolve(null)
  return rest<MatchRow>(`Match?id=eq.${id}&select=id,date,hour,status,type,local_points,visit_points,local_team:local_team_id(name,primary_color),visit_team:visit_team_id(name,primary_color),branch:branch_id(name),field:field_id(name)&limit=1`)
}

export function getTeam(id: string) {
  if (!isId(id)) return Promise.resolve(null)
  return rest<TeamRow>(`Team?id=eq.${id}&select=id,name,primary_color,category:category_id(type)&limit=1`)
}

// Récord del equipo (G–P o G–P–E) con sus partidos terminados.
export async function getTeamRecord(id: string) {
  if (!isId(id)) return null
  const rows = await restList<{ local_team_id: number; visit_team_id: number; local_points: number; visit_points: number; type: string | null }>(
    `Match?or=(local_team_id.eq.${id},visit_team_id.eq.${id})&status=eq.Terminado&select=local_team_id,visit_team_id,local_points,visit_points,type`
  )
  let g = 0, p = 0, e = 0
  rows.forEach(m => {
    if (m.type === 'Scrimmage') return
    const mine = String(m.local_team_id) === id ? m.local_points : m.visit_points
    const theirs = String(m.local_team_id) === id ? m.visit_points : m.local_points
    if (mine > theirs) g++
    else if (mine < theirs) p++
    else e++
  })
  if (g + p + e === 0) return null
  return e ? `${g}–${p}–${e}` : `${g}–${p}`
}

export async function getPlayer(id: string) {
  if (!isId(id)) return null
  const player = await rest<PlayerRow>(`Player?id=eq.${id}&select=id,name,number,position,active,team:team_id(name,primary_color,category:category_id(type))&limit=1`)
  // Igual que el sitio: un jugador desactivado no es público.
  return player && player.active !== false ? player : null
}

export function categoryLabel(type: string | null | undefined) {
  return type ? (CATEGORY_LABELS[type] || type) : ''
}

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function shortDate(iso: string | null | undefined) {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return ''
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${DAYS[dow]} ${d} ${MONTHS[m - 1]}`
}

export function matchFinished(m: MatchRow) {
  return m.status === 'Terminado' && m.local_points != null && m.visit_points != null
}

// ---------------------------------------------------------------------------
// Título, descripción e imagen de cada ruta
// ---------------------------------------------------------------------------

export type ShareMeta = { title: string; description: string; image: string; url: string }

export async function buildShareMeta(pathname: string, origin = SITE_URL): Promise<ShareMeta | null> {
  // La imagen sale del mismo dominio que se pidió (sirve también en las
  // vistas previas de Vercel antes de pasar a producción).
  const ogImage = (params: Record<string, string>) => `${origin}/api/og?${new URLSearchParams(params).toString()}`
  const parts = pathname.split('/').filter(Boolean)
  const [slug, section, id] = parts
  if (!slug || RESERVED.has(slug) || slug.includes('.') || section === 'admin' || parts.length > 3) return null

  const league = await getLeague(slug)
  if (!league) return null
  const url = `${SITE_URL}${pathname}`
  const leagueImage = (label?: string) => ogImage({ type: 'league', slug, ...(label ? { section: label } : {}) })

  if (section === 'partido' && id) {
    const m = await getMatch(id)
    if (m) {
      const a = m.local_team?.name || 'Local'
      const b = m.visit_team?.name || 'Visita'
      const finished = matchFinished(m)
      const where = [m.branch?.name, m.field?.name].filter(Boolean).join(' · ')
      return {
        title: finished ? `${a} ${m.local_points}–${m.visit_points} ${b}` : `${a} vs ${b}`,
        description: finished
          ? `Resultado final · ${league.name}${m.date ? ` · ${shortDate(m.date)}` : ''}`
          : [shortDate(m.date), m.hour ? m.hour.slice(0, 5) : null, where, league.name].filter(Boolean).join(' · '),
        image: ogImage({ type: 'match', id, slug }),
        url
      }
    }
  }

  if (section === 'equipos' && id) {
    const t = await getTeam(id)
    if (t) {
      return {
        title: `${t.name} · ${league.name}`,
        description: [categoryLabel(t.category?.type), 'Calendario, resultados, roster y estadísticas del equipo'].filter(Boolean).join(' · '),
        image: ogImage({ type: 'team', id, slug }),
        url
      }
    }
  }

  if (section === 'jugadores' && id) {
    const p = await getPlayer(id)
    if (p) {
      const num = p.number != null && p.number !== '' ? `#${p.number} ` : ''
      return {
        title: `${num}${p.name}`,
        description: [p.team?.name, categoryLabel(p.team?.category?.type), league.name].filter(Boolean).join(' · '),
        image: ogImage({ type: 'player', id, slug }),
        url
      }
    }
  }

  const sectionTitle = section ? SECTION_TITLES[section] : null
  return {
    title: sectionTitle ? `${sectionTitle} · ${league.name}` : `${league.name} · FlagStats`,
    description: `Calendario, resultados, tabla de posiciones y estadísticas de ${league.name}.`,
    image: leagueImage(sectionTitle || undefined),
    url
  }
}

function esc(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Página mínima solo para los lectores de vista previa (no ejecutan JS).
export function shareHtml(meta: ShareMeta) {
  const t = esc(meta.title)
  const d = esc(meta.description)
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${t}</title>
<meta name="description" content="${d}" />
<link rel="canonical" href="${esc(meta.url)}" />
<meta property="og:type" content="website" />
<meta property="og:locale" content="es_MX" />
<meta property="og:site_name" content="FlagStats" />
<meta property="og:url" content="${esc(meta.url)}" />
<meta property="og:title" content="${t}" />
<meta property="og:description" content="${d}" />
<meta property="og:image" content="${esc(meta.image)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${t}" />
<meta name="twitter:description" content="${d}" />
<meta name="twitter:image" content="${esc(meta.image)}" />
</head>
<body><h1>${t}</h1><p>${d}</p><p><a href="${esc(meta.url)}">${esc(meta.url)}</a></p></body>
</html>`
}
