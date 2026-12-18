// Mejoras · A4 — Imagen de vista previa (1200×630) para los enlaces
// compartidos. La pide la etiqueta og:image que arma middleware.ts:
//   /api/og?type=league&slug=…[&section=…]
//   /api/og?type=match&id=…&slug=…
//   /api/og?type=team&id=…&slug=…
//   /api/og?type=player&id=…&slug=…
// Estilo del rediseño 2027 con la identidad de cada liga (B1.1): letra de
// títulos, fondo (papel / tinta / color), esquinas, color de victoria e
// iniciales. Sin logos de imagen: pueden venir en WebP y el generador no lo lee.

import { ImageResponse } from '@vercel/og'
import { createElement } from 'react'
import type { CSSProperties, ReactElement, ReactNode } from 'react'
import {
  categoryLabel, getLeague, getMatch, getPlayer, getTeam, getTeamRecord, matchFinished, shortDate
} from './_share'
import type { LeagueRow } from './_share'

export const config = { runtime: 'edge' }

const W = 1200
const H = 630
const CDN = 'https://cdn.jsdelivr.net/fontsource/fonts'

// Letra de títulos de cada identidad (misma lista que src/utils/leagueTheme.ts).
const DISPLAY_FONTS: Record<string, { file: string; weight: 400 | 700 | 800 }> = {
  moderna: { file: 'bricolage-grotesque@latest/latin-800-normal', weight: 800 },
  condensada: { file: 'oswald@latest/latin-700-normal', weight: 700 },
  clasica: { file: 'fraunces@latest/latin-800-normal', weight: 800 },
  pesada: { file: 'archivo-black@latest/latin-400-normal', weight: 400 }
}

type FontDef = { name: string; data: ArrayBuffer; weight: 400 | 600 | 700 | 800; style: 'normal' }
const fontCache = new Map<string, Promise<ArrayBuffer>>()
function fetchFont(file: string) {
  if (!fontCache.has(file)) {
    const p = fetch(`${CDN}/${file}.woff`).then(r => {
      if (!r.ok) throw new Error(`font ${r.status}`)
      return r.arrayBuffer()
    })
    p.catch(() => fontCache.delete(file))
    fontCache.set(file, p)
  }
  return fontCache.get(file)!
}

async function loadFonts(headingFont: string): Promise<FontDef[]> {
  const display = DISPLAY_FONTS[headingFont] || DISPLAY_FONTS.moderna
  const [d, b600, b800] = await Promise.all([
    fetchFont(display.file).catch(() => fetchFont(DISPLAY_FONTS.moderna.file)),
    fetchFont('inter@latest/latin-600-normal'),
    fetchFont('inter@latest/latin-800-normal')
  ])
  return [
    { name: 'Display', data: d, weight: display.weight, style: 'normal' },
    { name: 'Inter', data: b600, weight: 600, style: 'normal' },
    { name: 'Inter', data: b800, weight: 800, style: 'normal' }
  ]
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function h(style: CSSProperties, ...children: ReactNode[]) {
  return createElement('div', { style: { display: 'flex', ...style } }, ...children)
}

const isHex = (c: unknown): c is string => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)

function rgb(hex: string) {
  let v = hex.replace('#', '')
  if (v.length === 3) v = v.split('').map(c => c + c).join('')
  return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16))
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map(c => c / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const onColor = (hex: string) => (ratio(hex, '#FFFFFF') >= ratio(hex, '#0E0E10') ? '#FFFFFF' : '#0E0E10')
const colorOr = (c: unknown, fallback = '#0E0E10') => (isHex(c) ? c : fallback)
function tint(hex: string, amount: number) {
  return '#' + rgb(hex).map(c => Math.round(c + (255 - c) * amount).toString(16).padStart(2, '0')).join('')
}

// Tamaño de letra según el largo, para que nombres largos quepan.
function fit(text: string, max: number, min: number, perChar: number) {
  return Math.max(min, Math.min(max, Math.floor(perChar / Math.max(1, text.length))))
}

// ---------------------------------------------------------------------------
// Identidad de la liga
// ---------------------------------------------------------------------------

type Look = {
  name: string
  accent: string
  accentInk: string
  secondary: string | null
  victory: string
  paper: string
  ink: string
  muted: string
  radius: number
  numberStyle: string
  logoShape: string
  upper: boolean
}

function lookFor(league: Pick<LeagueRow, 'name' | 'primary_color' | 'theme'>): Look {
  const t = (league.theme && typeof league.theme === 'object' ? league.theme : {}) as Record<string, unknown>
  const accent = colorOr(league.primary_color, '#2563EB')
  const background = t.background === 'tinta' || t.background === 'color' ? t.background : 'papel'
  const corners = t.corners === 'rectas' ? 0 : t.corners === 'redondas' ? 1.6 : 1
  const base = background === 'tinta'
    ? { paper: '#0E0E10', ink: '#F4F4F1', muted: '#A1A1AA' }
    : background === 'color'
      ? { paper: tint(accent, 0.9), ink: '#0E0E10', muted: '#4A4A52' }
      : { paper: '#F6F6F4', ink: '#0E0E10', muted: '#55555F' }
  return {
    name: league.name,
    accent,
    accentInk: onColor(accent),
    secondary: isHex(t.secondary_color) ? t.secondary_color : null,
    victory: isHex(t.victory_color) ? t.victory_color : '#15803D',
    ...base,
    radius: 28 * corners,
    numberStyle: typeof t.number_style === 'string' ? t.number_style : 'solido',
    logoShape: typeof t.logo_shape === 'string' ? t.logo_shape : 'circulo',
    upper: t.heading_font === 'condensada'
  }
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const core = words.filter(w => !/^(liga|de|del|la|las|los|el|y)$/i.test(w))
  return ((core.length ? core : words).slice(0, 2).map(w => w[0]).join('') || 'FS').toUpperCase()
}

// Escudo de iniciales con los colores de la liga.
function badge(look: Look, size: number) {
  const radius = look.logoShape === 'circulo' ? size / 2 : look.logoShape === 'cuadrado' ? Math.max(4, look.radius / 3) : 4
  return h(
    {
      width: size,
      height: size,
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius,
      background: look.accent,
      color: look.accentInk,
      borderTop: `${Math.round(size * 0.16)}px solid ${look.secondary || look.accentInk}`,
      fontFamily: 'Display',
      fontSize: Math.round(size * 0.36),
      paddingBottom: Math.round(size * 0.08)
    },
    initials(look.name)
  )
}

function display(look: Look, style: CSSProperties, text: string) {
  return h({ fontFamily: 'Display', ...(look.upper ? { textTransform: 'uppercase' } : {}), ...style }, text)
}

// Marco común: cinta de acento, eyebrow con la liga y pie con la marca.
function frame(look: Look, eyebrow: string, body: ReactNode, footLeft = '') {
  return h(
    { width: W, height: H, flexDirection: 'column', background: look.paper, color: look.ink, fontFamily: 'Inter' },
    h(
      { height: 14, width: W },
      h({ flex: 1, background: look.accent }),
      look.secondary ? h({ width: 336, background: look.secondary }) : null
    ),
    h(
      { flexDirection: 'column', flex: 1, padding: '34px 64px 0' },
      h(
        { alignItems: 'center' },
        badge(look, 44),
        h({ marginLeft: 16, fontSize: 24, fontWeight: 800, letterSpacing: 3, color: look.muted, textTransform: 'uppercase' }, eyebrow)
      ),
      h({ flex: 1, flexDirection: 'column', marginTop: 22 }, body)
    ),
    h(
      { justifyContent: 'space-between', alignItems: 'center', height: 76, margin: '0 64px', borderTop: `3px solid ${look.ink}` },
      h({ fontSize: 22, fontWeight: 600, color: look.muted }, footLeft),
      h({ fontSize: 28, fontWeight: 800, color: look.ink }, 'flag-stats.com')
    )
  )
}

// ---------------------------------------------------------------------------
// Tarjetas
// ---------------------------------------------------------------------------

function leagueCard(look: Look, section?: string | null) {
  const name = look.name
  return frame(
    look,
    section ? name : 'Liga de flag football',
    h(
      { flexDirection: 'column', justifyContent: 'center', flex: 1, paddingBottom: 24 },
      section ? h({ fontSize: 40, fontWeight: 800, color: look.paper === '#0E0E10' ? look.accent : look.ink, marginBottom: 12 }, section) : null,
      display(look, { fontSize: fit(name, 132, 64, 1500), lineHeight: 0.95, letterSpacing: -3 }, name),
      section ? null : h({ fontSize: 30, fontWeight: 600, color: look.muted, marginTop: 22 }, 'Calendario · Resultados · Tabla · Estadísticas')
    ),
    'Estadísticas y resultados'
  )
}

function matchCard(look: Look, m: NonNullable<Awaited<ReturnType<typeof getMatch>>>) {
  const finished = matchFinished(m)
  const localC = colorOr(m.local_team?.primary_color, '#2A2A30')
  const visitC = colorOr(m.visit_team?.primary_color, '#55555F')
  const localWon = finished && (m.local_points ?? 0) > (m.visit_points ?? 0)
  const visitWon = finished && (m.visit_points ?? 0) > (m.local_points ?? 0)
  const status = finished ? 'Final' : m.status === 'Por aprobar' ? 'Por aprobar' : [shortDate(m.date), m.hour?.slice(0, 5)].filter(Boolean).join(' · ')
  const stage = m.type && m.type !== 'Regular' && m.type !== 'Scrimmage' ? m.type : null

  const side = (name: string, color: string, score: number | null, align: 'left' | 'right', won: boolean, lost: boolean) => {
    const fg = onColor(color)
    const winColor = look.numberStyle === 'color' && won
    return h(
      { flex: 1, flexDirection: 'column', justifyContent: 'space-between', background: color, color: fg, padding: '26px 36px', alignItems: align === 'left' ? 'flex-start' : 'flex-end' },
      h(
        { alignItems: 'center', flexDirection: align === 'left' ? 'row' : 'row-reverse' },
        display(look, { fontSize: fit(name, 52, 30, 620), lineHeight: 1, textAlign: align }, name),
        won ? h({ margin: align === 'left' ? '0 0 0 14px' : '0 14px 0 0', padding: '5px 12px', borderRadius: 999, background: look.victory, color: onColor(look.victory), fontSize: 18, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1 }, 'Gana') : null
      ),
      finished
        ? h({
            fontFamily: 'Display',
            fontSize: 170,
            lineHeight: 0.85,
            opacity: lost ? 0.55 : 1,
            color: winColor ? look.victory : fg,
            ...(winColor ? { textShadow: '0 6px 0 rgba(0,0,0,.28)' } : {})
          }, String(score ?? 0))
        : h({}, '')
    )
  }

  return frame(
    look,
    [look.name, stage].filter(Boolean).join(' · '),
    h(
      { flexDirection: 'column', flex: 1, paddingBottom: 26 },
      h(
        { alignItems: 'center', marginBottom: 16 },
        h({ fontSize: 26, fontWeight: 800, background: finished ? look.ink : look.accent, color: finished ? look.paper : look.accentInk, padding: '6px 18px', borderRadius: 999 }, status || 'Próximo partido')
      ),
      h(
        { flex: 1, borderRadius: look.radius, overflow: 'hidden', position: 'relative' },
        side(m.local_team?.name || 'Local', localC, m.local_points, 'left', localWon, visitWon),
        side(m.visit_team?.name || 'Visita', visitC, m.visit_points, 'right', visitWon, localWon),
        finished ? null : h({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
          h({ fontFamily: 'Display', fontSize: 72, background: look.paper, color: look.ink, borderRadius: 999, width: 150, height: 150, alignItems: 'center', justifyContent: 'center' }, 'VS'))
      )
    ),
    [m.branch?.name, m.field?.name].filter(Boolean).join(' · ')
  )
}

function teamCard(look: Look, t: NonNullable<Awaited<ReturnType<typeof getTeam>>>, record: string | null) {
  const color = colorOr(t.primary_color)
  const fg = onColor(color)
  return frame(
    look,
    [look.name, categoryLabel(t.category?.type)].filter(Boolean).join(' · '),
    h(
      { flex: 1, marginBottom: 26, borderRadius: look.radius, background: color, color: fg, padding: '36px 44px', flexDirection: 'column', justifyContent: 'space-between' },
      display(look, { fontSize: fit(t.name, 120, 60, 1250), lineHeight: 0.95, letterSpacing: -2 }, t.name),
      record
        ? h({ alignItems: 'baseline' }, h({ fontFamily: 'Display', fontSize: 72 }, record), h({ fontSize: 28, fontWeight: 600, marginLeft: 18, opacity: 0.85 }, 'en la temporada'))
        : h({ fontSize: 28, fontWeight: 600, opacity: 0.85 }, 'Calendario, resultados y roster')
    ),
    'Equipo'
  )
}

function playerCard(look: Look, p: NonNullable<Awaited<ReturnType<typeof getPlayer>>>) {
  const color = colorOr(p.team?.primary_color)
  const hasNumber = p.number != null && p.number !== ''
  const num = hasNumber ? String(p.number) : '00'
  // Un color que no se distingue del fondo se cambia por la tinta.
  const numColor = ratio(color, look.paper) < 1.6 ? look.ink : color
  return frame(
    look,
    [look.name, categoryLabel(p.team?.category?.type)].filter(Boolean).join(' · '),
    h(
      { flex: 1, alignItems: 'center', paddingBottom: 26 },
      h({ fontFamily: 'Display', fontSize: num.length > 2 ? 250 : 320, lineHeight: 0.8, color: hasNumber ? numColor : look.muted, letterSpacing: -12, marginRight: 48 }, num),
      h(
        { flexDirection: 'column', flex: 1 },
        p.position ? h({ fontSize: 28, fontWeight: 800, color: numColor, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 10 }, p.position) : null,
        display(look, { fontSize: fit(p.name, 92, 48, 1100), lineHeight: 0.95, letterSpacing: -2 }, p.name),
        p.team?.name ? h({ fontSize: 34, fontWeight: 600, color: look.muted, marginTop: 16 }, p.team.name) : null
      )
    ),
    'Ficha del jugador'
  )
}

// ---------------------------------------------------------------------------

export default async function handler(request: Request) {
  const params = new URL(request.url).searchParams
  const type = params.get('type') || 'league'
  const slug = params.get('slug') || ''
  const id = params.get('id') || ''

  const league = slug ? await getLeague(slug) : null
  const look = lookFor(league || { name: 'FlagStats', primary_color: '#E6007E', theme: null })
  const headingFont = typeof league?.theme?.heading_font === 'string' ? league.theme.heading_font : 'moderna'
  const fontsPromise = loadFonts(headingFont)

  let element: ReactNode = null
  if (type === 'match') {
    const m = await getMatch(id)
    if (m) element = matchCard(look, m)
  } else if (type === 'team') {
    const [t, record] = await Promise.all([getTeam(id), getTeamRecord(id)])
    if (t) element = teamCard(look, t, record)
  } else if (type === 'player') {
    const p = await getPlayer(id)
    if (p) element = playerCard(look, p)
  }
  if (!element) element = leagueCard(look, params.get('section'))

  return new ImageResponse(element as ReactElement, {
    width: W,
    height: H,
    fonts: await fontsPromise,
    headers: {
      // Se regenera cada 10 min como máximo (un marcador puede cambiar).
      'Cache-Control': 'public, max-age=600, s-maxage=600, stale-while-revalidate=3600'
    }
  })
}
