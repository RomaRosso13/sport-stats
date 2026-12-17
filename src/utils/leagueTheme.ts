/**
 * Mejoras · B1.1 — Identidad de la liga.
 *
 * Todo lo que el admin elige en Configuración → Identidad vive en
 * League.theme (jsonb) más las columnas de siempre (name, image_url,
 * primary_color). Este módulo:
 *  - completa la identidad con los valores por omisión (una liga que nunca
 *    la configuró se ve exactamente como antes),
 *  - la aplica a toda la página como variables CSS y atributos en <html>
 *    (styles/leagueTheme.css hace el resto),
 *  - carga la letra de títulos elegida solo cuando se usa.
 *
 * El mismo catálogo lo usan las imágenes exportables (exportKit.js) y la
 * vista previa al compartir (api/og.ts tiene su propia copia mínima).
 */

import { hexToRgb, isValidHex, mixWithWhite, mixWithDark } from './colorMath'

export type BackgroundMode = 'papel' | 'tinta' | 'color'
export type HeadingFont = 'moderna' | 'condensada' | 'clasica' | 'pesada'
export type Corners = 'rectas' | 'suaves' | 'redondas'
export type LogoShape = 'circulo' | 'cuadrado' | 'escudo'
export type NumberStyle = 'solido' | 'contorno' | 'color'
export type HomeLayout = 'noticia' | 'marcador' | 'tabla'

export type LeagueTheme = {
  secondary_color: string | null
  victory_color: string | null
  background: BackgroundMode
  heading_font: HeadingFont
  corners: Corners
  logo_shape: LogoShape
  logo_mono_url: string | null
  cover_url: string | null
  number_style: NumberStyle
  home_layout: HomeLayout
}

export const DEFAULT_ACCENT = '#2563EB'
export const DEFAULT_VICTORY = '#15803D'

export const THEME_DEFAULTS: LeagueTheme = {
  secondary_color: null,
  victory_color: null,
  background: 'papel',
  heading_font: 'moderna',
  corners: 'suaves',
  logo_shape: 'circulo',
  logo_mono_url: null,
  cover_url: null,
  number_style: 'solido',
  home_layout: 'noticia'
}

export const HEADING_FONTS: Record<HeadingFont, { label: string; family: string; google: string | null; canvasWeight: number }> = {
  moderna: { label: 'Moderna', family: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', system-ui, sans-serif", google: null, canvasWeight: 800 },
  condensada: { label: 'Condensada', family: "'Oswald', 'Bricolage Grotesque Variable', system-ui, sans-serif", google: 'Oswald:wght@500;600;700', canvasWeight: 700 },
  clasica: { label: 'Clásica', family: "'Fraunces', Georgia, serif", google: 'Fraunces:opsz,wght@9..144,700;9..144,800;9..144,900', canvasWeight: 800 },
  pesada: { label: 'Pesada', family: "'Archivo Black', 'Bricolage Grotesque Variable', system-ui, sans-serif", google: 'Archivo+Black', canvasWeight: 400 }
}

export const BACKGROUND_LABELS: Record<BackgroundMode, string> = { papel: 'Papel', tinta: 'Tinta', color: 'Color' }
export const CORNER_LABELS: Record<Corners, string> = { rectas: 'Rectas', suaves: 'Suaves', redondas: 'Redondas' }
export const LOGO_SHAPE_LABELS: Record<LogoShape, string> = { circulo: 'Círculo', cuadrado: 'Cuadrado', escudo: 'Escudo' }
export const NUMBER_STYLE_LABELS: Record<NumberStyle, string> = { solido: 'Sólidos', contorno: 'Contorno', color: 'En color' }
export const HOME_LAYOUT_LABELS: Record<HomeLayout, string> = { noticia: 'Noticia', marcador: 'Marcador', tabla: 'Tabla' }

// Multiplicador de esquinas para el canvas de las imágenes exportables.
export const CORNER_FACTOR: Record<Corners, number> = { rectas: 0, suaves: 1, redondas: 1.6 }

function pick<T extends string>(value: unknown, options: Record<T, unknown>, fallback: T): T {
  return typeof value === 'string' && value in options ? (value as T) : fallback
}

const hexOrNull = (v: unknown) => (typeof v === 'string' && isValidHex(v) ? v : null)
const urlOrNull = (v: unknown) => (typeof v === 'string' && /^https?:\/\//.test(v) ? v : null)

/** Identidad completa de una liga (con valores por omisión). */
export function normalizeTheme(raw: unknown): LeagueTheme {
  const t = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    secondary_color: hexOrNull(t.secondary_color),
    victory_color: hexOrNull(t.victory_color),
    background: pick(t.background, BACKGROUND_LABELS, THEME_DEFAULTS.background),
    heading_font: pick(t.heading_font, HEADING_FONTS, THEME_DEFAULTS.heading_font),
    corners: pick(t.corners, CORNER_LABELS, THEME_DEFAULTS.corners),
    logo_shape: pick(t.logo_shape, LOGO_SHAPE_LABELS, THEME_DEFAULTS.logo_shape),
    logo_mono_url: urlOrNull(t.logo_mono_url),
    cover_url: urlOrNull(t.cover_url),
    number_style: pick(t.number_style, NUMBER_STYLE_LABELS, THEME_DEFAULTS.number_style),
    home_layout: pick(t.home_layout, HOME_LAYOUT_LABELS, THEME_DEFAULTS.home_layout)
  }
}

// ---------------------------------------------------------------------------
// Color
// ---------------------------------------------------------------------------

function luminance(hex: string) {
  const { r, g, b } = hexToRgb(hex)
  const lin = [r, g, b].map(v => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

export function contrastRatio(a: string, b: string) {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Blanco o tinta, lo que mejor se lea encima de `hex`. */
export function inkOn(hex: string) {
  return contrastRatio(hex, '#FFFFFF') >= contrastRatio(hex, '#0E0E10') ? '#FFFFFF' : '#0E0E10'
}

function mixHex(a: string, b: string, t: number) {
  const A = hexToRgb(a)
  const B = hexToRgb(b)
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0')
  return `#${ch(A.r, B.r)}${ch(A.g, B.g)}${ch(A.b, B.b)}`
}

/** Versión de `hex` que se distingue sobre `bg` (oscurece o aclara si hace falta). */
export function visibleOn(hex: string, bg: string, min = 2.2) {
  if (contrastRatio(hex, bg) >= min) return hex
  return luminance(bg) > 0.4 ? mixHex(hex, '#000000', 0.5) : mixHex(hex, '#FFFFFF', 0.55)
}

/** Colores resueltos de una liga. */
export function resolveColors(league: { primary_color?: string | null } | null, theme: LeagueTheme) {
  const accent = isValidHex(league?.primary_color) ? league!.primary_color! : DEFAULT_ACCENT
  const accentInk = inkOn(accent)
  // Sin color de apoyo, se usa el de texto sobre el principal (blanco o tinta).
  const secondary = theme.secondary_color || accentInk
  const victory = theme.victory_color || DEFAULT_VICTORY
  return { accent, accentInk, secondary, secondaryInk: inkOn(secondary), victory, victoryInk: inkOn(victory) }
}

/** Mensaje de contraste para el admin. */
export function contrastMessage(accent: string) {
  const ratio = contrastRatio(accent, inkOn(accent))
  const r = ratio.toFixed(1)
  if (ratio >= 4.5) return { ok: true, text: `Contraste ${r}:1 · el texto se lee bien` }
  if (ratio >= 3) return { ok: true, text: `Contraste ${r}:1 · bien para títulos, justo para texto chico` }
  return { ok: false, text: `Contraste ${r}:1 · bajo, prueba un tono más oscuro o más claro` }
}

// ---------------------------------------------------------------------------
// Letra
// ---------------------------------------------------------------------------

const loadedFonts = new Set<string>()

export function loadHeadingFont(font: HeadingFont) {
  const spec = HEADING_FONTS[font]?.google
  if (!spec || loadedFonts.has(spec) || typeof document === 'undefined') return
  loadedFonts.add(spec)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`
  link.dataset.leagueFont = font
  document.head.appendChild(link)
}

// ---------------------------------------------------------------------------
// Aplicar a la página
// ---------------------------------------------------------------------------

type ThemedLeague = { primary_color?: string | null; theme?: unknown } | null

let current: { league: ThemedLeague; theme: LeagueTheme } = { league: null, theme: THEME_DEFAULTS }

const RADII: Record<Corners, Record<string, string> | null> = {
  suaves: null, // los de tokens.css
  rectas: { xs: '0px', sm: '0px', md: '0px', lg: '0px', xl: '0px', pill: '0px' },
  redondas: { xs: '10px', sm: '16px', md: '22px', lg: '28px', xl: '36px', pill: '999px' }
}

/**
 * Aplica la identidad a <html>. `themeOverride` sirve para la vista previa
 * en vivo de Configuración (sin guardar todavía).
 */
export function applyLeagueTheme(league: ThemedLeague, themeOverride?: LeagueTheme) {
  current = { league, theme: themeOverride ?? normalizeTheme(league?.theme) }
  render()
}

/** Se vuelve a calcular al cambiar claro/oscuro (los tintes dependen de eso). */
export function reapplyLeagueTheme() {
  render()
}

export function getAppliedTheme() {
  return current.theme
}

function render() {
  if (typeof document === 'undefined') return
  const { league, theme } = current
  const root = document.documentElement
  const style = root.style
  const isDark = root.getAttribute('data-theme') === 'dark'
  const c = resolveColors(league, theme)

  root.setAttribute('data-league-bg', theme.background)
  root.setAttribute('data-league-corners', theme.corners)
  root.setAttribute('data-league-num', theme.number_style)
  root.setAttribute('data-league-font', theme.heading_font)
  root.setAttribute('data-league-secondary', theme.secondary_color ? 'custom' : 'auto')
  root.setAttribute('data-league-victory', theme.victory_color ? 'custom' : 'auto')

  style.setProperty('--accent-ink', c.accentInk)
  style.setProperty('--secondary', c.secondary)
  style.setProperty('--secondary-ink', c.secondaryInk)
  style.setProperty('--victory', c.victory)
  style.setProperty('--victory-ink', c.victoryInk)
  // Para texto/números sobre el fondo de la página (no sobre bloques de color).
  const paperNow = isDark ? '#0E0E10' : '#F6F6F4'
  style.setProperty('--victory-text', visibleOn(c.victory, paperNow, 3))
  style.setProperty('--accent-text', visibleOn(c.accent, paperNow, 3))

  loadHeadingFont(theme.heading_font)
  style.setProperty('--font-display', HEADING_FONTS[theme.heading_font].family)

  const radii = RADII[theme.corners]
  ;['xs', 'sm', 'md', 'lg', 'xl', 'pill'].forEach(k => {
    if (radii) style.setProperty(`--radius-${k}`, radii[k])
    else style.removeProperty(`--radius-${k}`)
  })

  // Fondo "Color": la página toma un tinte del color de la liga.
  const tintKeys = ['--paper', '--soft', '--hover', '--line', '--line-soft', '--control-border']
  if (theme.background === 'color') {
    const rgb = hexToRgb(c.accent)
    if (isDark) {
      style.setProperty('--paper', mixWithDark(rgb, 0.9))
      style.setProperty('--soft', mixWithDark(rgb, 0.78))
      style.setProperty('--hover', mixWithDark(rgb, 0.84))
      style.setProperty('--line', mixWithDark(rgb, 0.7))
      style.setProperty('--line-soft', mixWithDark(rgb, 0.8))
      style.setProperty('--control-border', mixWithDark(rgb, 0.62))
    } else {
      style.setProperty('--paper', mixWithWhite(rgb, 0.9))
      style.setProperty('--soft', mixWithWhite(rgb, 0.8))
      style.setProperty('--hover', mixWithWhite(rgb, 0.85))
      style.setProperty('--line', mixWithWhite(rgb, 0.68))
      style.setProperty('--line-soft', mixWithWhite(rgb, 0.8))
      style.setProperty('--control-border', mixWithWhite(rgb, 0.6))
    }
  } else {
    tintKeys.forEach(k => style.removeProperty(k))
  }
}

// ---------------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------------

const SKIP_WORDS = /^(liga|de|del|la|las|los|el|y)$/i

export function leagueInitials(name: string | null | undefined) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  const core = words.filter(w => !SKIP_WORDS.test(w))
  return ((core.length ? core : words).slice(0, 2).map(w => w[0]).join('') || 'FS').toUpperCase()
}

/** Ícono SVG (iniciales con los colores de la liga) para la pestaña cuando no hay logo. */
export function initialsFaviconSvg(name: string, league: ThemedLeague, theme: LeagueTheme) {
  const c = resolveColors(league, theme)
  const initials = leagueInitials(name)
  const shape = theme.logo_shape === 'circulo'
    ? `<circle cx="32" cy="32" r="32" fill="${c.accent}"/>`
    : theme.logo_shape === 'escudo'
      ? `<path d="M2 2H62V40L32 62L2 40Z" fill="${c.accent}"/><path d="M2 2H62V12H2Z" fill="${c.secondary}"/>`
      : `<rect width="64" height="64" rx="12" fill="${c.accent}"/>`
  const size = initials.length > 1 ? 26 : 34
  const y = theme.logo_shape === 'escudo' ? 40 : 43
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${shape}<text x="32" y="${y}" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="${size}" fill="${c.accentInk}">${initials}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

export type ThemePreset = {
  key: string
  label: string
  primary_color: string
  theme: Partial<LeagueTheme>
}

export const THEME_PRESETS: ThemePreset[] = [
  { key: 'king', label: 'Clásica rosa', primary_color: '#E6007E', theme: { secondary_color: '#FFD400', victory_color: '#22C55E', background: 'papel', heading_font: 'moderna', corners: 'suaves', logo_shape: 'escudo', number_style: 'solido', home_layout: 'noticia' } },
  { key: 'noche', label: 'Nocturna', primary_color: '#00C2A8', theme: { secondary_color: '#FFD400', victory_color: '#9BE15D', background: 'tinta', heading_font: 'condensada', corners: 'rectas', logo_shape: 'cuadrado', number_style: 'contorno', home_layout: 'marcador' } },
  { key: 'tradicion', label: 'Tradición', primary_color: '#0B3D91', theme: { secondary_color: '#C9A227', victory_color: '#2E9E5B', background: 'papel', heading_font: 'clasica', corners: 'rectas', logo_shape: 'escudo', number_style: 'color', home_layout: 'tabla' } },
  { key: 'brava', label: 'Brava', primary_color: '#FF5A1F', theme: { secondary_color: '#0E0E10', victory_color: '#FFD400', background: 'color', heading_font: 'pesada', corners: 'redondas', logo_shape: 'circulo', number_style: 'color', home_layout: 'noticia' } }
]

export const PRIMARY_SWATCHES = ['#E6007E', '#2563EB', '#0B3D91', '#00A36C', '#00C2A8', '#FF5A1F', '#7C3AED', '#0E0E10']
export const SECONDARY_SWATCHES = ['#FFD400', '#C9A227', '#00C2A8', '#FF8FB1', '#9BE15D', '#38BDF8', '#FFFFFF', '#0E0E10']
export const VICTORY_SWATCHES = ['#15803D', '#22C55E', '#9BE15D', '#FFD400', '#C9A227', '#38BDF8']
