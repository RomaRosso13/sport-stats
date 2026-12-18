import { getContrastText, isValidHex, isTooLightForPaper, relativeLuminance, hexToRgb } from './colorMath'
import { CORNER_FACTOR, HEADING_FONTS, normalizeTheme, resolveColors } from './leagueTheme'
import { getActiveSponsors } from '../services/sponsor.service.js'

// Rediseño 2027 · Base común de las imágenes exportables (Fase 5.5 · E1).
// Todo se dibuja a mano con Canvas 2D — html2canvas necesita clonar la
// página en un <iframe> oculto y ese paso se cuelga en Safari. La vista
// previa del panel usa exactamente este mismo dibujo (a menor escala), así
// que lo que se ve es lo que se descarga.

// `let` a propósito: setExportIdentity() la cambia por la letra de títulos
// de la liga y los módulos que la importan ven el valor nuevo.
export let DISPLAY = '"Bricolage Grotesque Variable", "Bricolage Grotesque", system-ui, sans-serif'
export const BODY = '"Inter Variable", "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

// Mismos valores que tokens.css (el canvas no lee variables CSS).
export const EXPORT_THEMES = {
  light: { mode: 'light', bg: '#F6F6F4', ink: '#0E0E10', muted: '#55555F', faint: '#8A8A93', line: '#DCDCD8', soft: '#ECECE8' },
  dark: { mode: 'dark', bg: '#0E0E10', ink: '#F4F4F1', muted: '#A1A1AA', faint: '#6B6B74', line: '#2C2C31', soft: '#1A1A1E' }
}

// ---------------------------------------------------------------------------
// Mejoras · B1.1 — Identidad de la liga en las imágenes
// ---------------------------------------------------------------------------

let identity = { corner: 1, numberStyle: 'solido', victory: '#15803D', lightTint: null, background: 'papel' }

function tint(hex, amount) {
  const { r, g, b } = hexToRgb(hex)
  const m = c => Math.round(c + (255 - c) * amount).toString(16).padStart(2, '0')
  return `#${m(r)}${m(g)}${m(b)}`
}

// Letra de títulos, esquinas, números y fondo "Color" de la liga.
export function setExportIdentity(league) {
  const theme = normalizeTheme(league?.theme)
  const colors = resolveColors(league, theme)
  const family = HEADING_FONTS[theme.heading_font].family.replace(/'/g, '"')
  if (family !== DISPLAY) {
    DISPLAY = family
    fontsReady = null
  }
  identity = {
    corner: CORNER_FACTOR[theme.corners] ?? 1,
    numberStyle: theme.number_style,
    victory: colors.victory,
    background: theme.background,
    lightTint: theme.background === 'color'
      ? { bg: tint(colors.accent, 0.9), line: tint(colors.accent, 0.68), soft: tint(colors.accent, 0.8) }
      : null
  }
}

/** Fondo por omisión del panel de exportar según la identidad. */
export function defaultExportBackground(league) {
  return normalizeTheme(league?.theme).background === 'tinta' ? 'dark' : 'light'
}

export function getExportIdentity() {
  return identity
}

export const BACKGROUND_OPTIONS = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'image', label: 'Foto' }
]

export const PAD = 24

let fontsReady = null

// Las fuentes son autoalojadas (@fontsource) y el navegador solo las baja
// cuando algo las usa: si el canvas dibuja antes, sale con system-ui. Se
// piden explícitamente una vez y se espera a que estén.
export function ensureExportFonts() {
  if (fontsReady) return fontsReady
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve()
  const wanted = [
    `800 40px ${DISPLAY}`,
    `700 40px ${DISPLAY}`,
    `400 14px ${BODY}`,
    `600 14px ${BODY}`,
    `700 14px ${BODY}`,
    `800 14px ${BODY}`
  ]
  fontsReady = Promise.all(wanted.map(f => document.fonts.load(f).catch(() => null))).then(() => undefined)
  return fontsReady
}

export function getTheme(backgroundMode) {
  if (backgroundMode !== 'light') return EXPORT_THEMES.dark
  return identity.lightTint ? { ...EXPORT_THEMES.light, ...identity.lightTint } : EXPORT_THEMES.light
}

export function teamColor(hex, theme) {
  if (!isValidHex(hex)) return theme.faint
  // Un equipo blanco sobre papel desaparece: se usa la tinta en su lugar.
  if (theme.mode === 'light' && isTooLightForPaper(hex)) return theme.ink
  // …y uno casi negro sobre fondo oscuro, igual: se usa un gris visible.
  if (theme.mode === 'dark' && relativeLuminance(hex) < 0.02) return theme.muted
  return hex
}

export function contrastOn(hex) {
  return isValidHex(hex) ? getContrastText(hex) : '#FFFFFF'
}

export function loadImage(url) {
  return new Promise(resolve => {
    if (!url) { resolve(null); return }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

// ---------------------------------------------------------------------------
// Mejoras · D3 — Patrocinadores en el pie de las imágenes
// ---------------------------------------------------------------------------

let sponsorsVisible = true
let sponsorImgs = []

/** El panel de exportar lo apaga con "Mostrar patrocinadores". */
export function setExportSponsorsVisible(visible) {
  sponsorsVisible = !!visible
}

/** Patrocinadores marcados "en las imágenes" (con o sin logo). */
export async function getImageSponsors(leagueId) {
  if (!leagueId) return []
  const rows = await getActiveSponsors(leagueId)
  return rows.filter(s => s.on_images)
}

async function loadSponsorImages(league) {
  if (!sponsorsVisible || !league?.id) return []
  const rows = await getImageSponsors(league.id)
  const imgs = await Promise.all(rows.slice(0, 6).map(async s => ({ name: s.name, img: await loadImage(s.logo_url) })))
  return imgs
}

// Fuentes + logo de la liga + foto de fondo + patrocinadores, en paralelo.
export async function prepareExport({ league, backgroundMode, backgroundImageUrl }) {
  setExportIdentity(league)
  const [, leagueLogoImg, bgImg, sponsors] = await Promise.all([
    ensureExportFonts(),
    loadImage(league?.image_url),
    backgroundMode === 'image' ? loadImage(backgroundImageUrl) : Promise.resolve(null),
    loadSponsorImages(league).catch(() => [])
  ])
  sponsorImgs = sponsors
  return { leagueLogoImg, bgImg }
}

export function createExportCanvas(width, height, scale) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.scale(scale, scale)
  ctx.textBaseline = 'alphabetic'
  return { canvas, ctx }
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

export function setFont(ctx, weight, size, family = BODY) {
  ctx.font = `${weight} ${size}px ${family}`
}

export function truncateToWidth(ctx, text, maxWidth) {
  const str = String(text ?? '')
  if (ctx.measureText(str).width <= maxWidth) return str
  let end = str.length
  while (end > 1 && ctx.measureText(str.slice(0, end) + '…').width > maxWidth) end--
  return str.slice(0, end) + '…'
}

// Achica la fuente hasta que el texto quepa (sin bajar de minSize; si aun
// así no cabe, se recorta). Deja la fuente puesta y regresa el tamaño.
export function fitText(ctx, text, maxWidth, { weight = 800, max = 40, min = 14, family = DISPLAY } = {}) {
  let size = max
  setFont(ctx, weight, size, family)
  while (size > min && ctx.measureText(text).width > maxWidth) {
    size -= 1
    setFont(ctx, weight, size, family)
  }
  return size
}

// Letras con tracking (los eyebrows en mayúsculas) — Safari no soporta
// ctx.letterSpacing, así que se dibuja letra por letra.
export function drawTracked(ctx, text, x, y, tracking = 1.2, align = 'left') {
  const chars = [...String(text)]
  const widths = chars.map(c => ctx.measureText(c).width)
  const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1)
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x
  const prevAlign = ctx.textAlign
  ctx.textAlign = 'left'
  chars.forEach((c, i) => {
    ctx.fillText(c, cx, y)
    cx += widths[i] + tracking
  })
  ctx.textAlign = prevAlign
  return total
}

// Número hueco (contorno) — el mismo recurso de los dorsales del sitio.
export function drawHollowText(ctx, text, x, y, color, lineWidth = 1.5) {
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineWidth = lineWidth
  ctx.strokeStyle = color
  ctx.strokeText(text, x, y)
  ctx.restore()
}

// ---------------------------------------------------------------------------
// Imágenes y formas
// ---------------------------------------------------------------------------

export function drawCover(ctx, img, x, y, w, h) {
  const boxRatio = w / h
  const imgRatio = img.width / img.height
  let sx, sy, sw, sh
  if (imgRatio > boxRatio) {
    sh = img.height; sw = sh * boxRatio; sx = (img.width - sw) / 2; sy = 0
  } else {
    sw = img.width; sh = sw / boxRatio; sx = 0; sy = (img.height - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

export function drawImageContain(ctx, img, cx, cy, size) {
  const r = img.width / img.height
  const dw = r > 1 ? size : size * r
  const dh = r > 1 ? size / r : size
  ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh)
}

// ctx.roundRect() solo existe desde Safari 16.4 — se dibuja a mano.
export function roundedRectPath(ctx, x, y, w, h, r) {
  // Las esquinas siguen la identidad de la liga (rectas / suaves / redondas).
  const rr = Math.max(0, Math.min(r * identity.corner, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + rr, rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr)
  ctx.lineTo(x + rr, y + h)
  ctx.arcTo(x, y + h, x, y + h - rr, rr)
  ctx.lineTo(x, y + rr)
  ctx.arcTo(x, y, x + rr, y, rr)
  ctx.closePath()
}

export function fillRounded(ctx, x, y, w, h, r, color) {
  roundedRectPath(ctx, x, y, w, h, r)
  ctx.fillStyle = color
  ctx.fill()
}

export function hline(ctx, x1, x2, y, color, width = 1) {
  ctx.fillStyle = color
  ctx.fillRect(x1, y - width / 2, x2 - x1, width)
}

// ---------------------------------------------------------------------------
// Piezas de la tarjeta
// ---------------------------------------------------------------------------

// Fondo: papel, tinta, o la foto subida con un velo oscuro para que el
// texto claro se lea sobre cualquier foto.
export function drawBackground(ctx, { width, height, backgroundMode, bgImg, theme }) {
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, width, height)
  if (backgroundMode === 'image' && bgImg) {
    drawCover(ctx, bgImg, 0, 0, width, height)
    const veil = ctx.createLinearGradient(0, 0, 0, height)
    veil.addColorStop(0, 'rgba(14,14,16,0.78)')
    veil.addColorStop(0.45, 'rgba(14,14,16,0.6)')
    veil.addColorStop(1, 'rgba(14,14,16,0.88)')
    ctx.fillStyle = veil
    ctx.fillRect(0, 0, width, height)
  }
}

// Encabezado editorial: logo chico + liga (eyebrow), título gigante y
// subtítulo; cierra con la regla gruesa de las secciones del sitio.
// Regresa la y donde empieza el contenido.
export function drawHeader(ctx, { width, theme, accent, league, leagueLogoImg, title, subtitle, aside, dateBadge }) {
  const x = PAD
  let y = PAD

  // Cinta de acento arriba (el color de la liga)
  ctx.fillStyle = accent
  ctx.fillRect(0, 0, width, 5)

  const logo = 18
  if (leagueLogoImg) {
    ctx.save()
    roundedRectPath(ctx, x, y, logo, logo, 5)
    ctx.clip()
    drawImageContain(ctx, leagueLogoImg, x + logo / 2, y + logo / 2, logo)
    ctx.restore()
  } else {
    fillRounded(ctx, x, y, logo, logo, 5, accent)
    ctx.fillStyle = contrastOn(accent)
    setFont(ctx, 800, 10, DISPLAY)
    ctx.textAlign = 'center'
    ctx.fillText((league?.name || 'F').charAt(0).toUpperCase(), x + logo / 2, y + 13)
  }

  ctx.fillStyle = theme.muted
  setFont(ctx, 700, 8.5)
  ctx.textAlign = 'left'
  const eyebrowMax = width - x - logo - 8 - PAD - (aside ? 90 : 0)
  drawTracked(ctx, truncateToWidth(ctx, (league?.name || '').toUpperCase(), eyebrowMax), x + logo + 8, y + 12.5, 1.1)

  if (aside) {
    ctx.fillStyle = theme.muted
    setFont(ctx, 700, 8.5)
    drawTracked(ctx, aside.toUpperCase(), width - PAD, y + 12.5, 1.1, 'right')
  }

  y += logo + 14

  // Fecha grande a la derecha del título (día en número + mes/día arriba)
  let badgeW = 0
  if (dateBadge) {
    setFont(ctx, 800, 40, DISPLAY)
    badgeW = ctx.measureText(dateBadge.num).width
    setFont(ctx, 700, 8)
    badgeW = Math.max(badgeW, ctx.measureText(dateBadge.top).width + 8)
  }
  const titleMax = width - PAD * 2 - (badgeW ? badgeW + 14 : 0)

  ctx.fillStyle = theme.ink
  ctx.textAlign = 'left'
  const size = fitText(ctx, title || '', titleMax, { max: 38, min: 20 })
  const titleTop = y
  y += size * 0.82
  ctx.fillText(truncateToWidth(ctx, title || '', titleMax), x, y)

  if (dateBadge) {
    const numY = Math.max(y, titleTop + 42)
    setFont(ctx, 800, 40, DISPLAY)
    ctx.fillStyle = accent
    ctx.textAlign = 'right'
    ctx.fillText(dateBadge.num, width - PAD, numY)
    setFont(ctx, 700, 8)
    ctx.fillStyle = theme.muted
    drawTracked(ctx, dateBadge.top, width - PAD, numY - 33, 1, 'right')
    y = Math.max(y, numY - (subtitle ? 6 : 0))
  }

  if (subtitle) {
    y += 15
    ctx.fillStyle = theme.muted
    setFont(ctx, 600, 10.5)
    // La fecha grande deja la alineación a la derecha: se regresa a la izquierda.
    ctx.textAlign = 'left'
    ctx.fillText(truncateToWidth(ctx, subtitle, width - PAD * 2), x, y)
  }

  y += 12
  hline(ctx, PAD, width - PAD, y, theme.ink, 2)
  return y + 1
}

// Pie: marca de FlagStats a la derecha y, si hay, los patrocinadores a la
// izquierda (cada logo sobre una pastilla blanca para que se lea en
// cualquier fondo). Regresa la y donde termina el espacio útil.
export const FOOTER_H = 30
const SPONSOR_FOOTER_H = 44

function drawSponsors(ctx, { width, height, theme }) {
  const chipH = 20
  const y = height - 12 - chipH
  const maxRight = width / 2 + 40
  let x = PAD
  setFont(ctx, 700, 6.5)
  ctx.fillStyle = theme.faint
  ctx.textAlign = 'left'
  drawTracked(ctx, 'PATROCINAN', x, y - 4, 0.9)
  for (const s of sponsorImgs) {
    let w
    if (s.img) {
      const ratio = s.img.width / s.img.height || 1
      w = Math.min(64, Math.max(chipH, (chipH - 6) * ratio + 8))
    } else {
      setFont(ctx, 800, 8.5, DISPLAY)
      w = Math.min(80, ctx.measureText(s.name).width + 12)
    }
    if (x + w > maxRight) break
    fillRounded(ctx, x, y, w, chipH, 5, '#FFFFFF')
    if (s.img) {
      const ratio = s.img.width / s.img.height || 1
      const ih = chipH - 6
      const iw = Math.min(w - 8, ih * ratio)
      const h2 = iw / ratio
      ctx.drawImage(s.img, x + (w - iw) / 2, y + (chipH - h2) / 2, iw, h2)
    } else {
      ctx.fillStyle = '#0E0E10'
      ctx.textAlign = 'center'
      setFont(ctx, 800, 8.5, DISPLAY)
      ctx.fillText(truncateToWidth(ctx, s.name, w - 8), x + w / 2, y + 13.5)
      ctx.textAlign = 'left'
    }
    x += w + 6
  }
}

export function drawFooter(ctx, { width, height, theme, note }) {
  const withSponsors = sponsorsVisible && sponsorImgs.length > 0
  const y = height - 14
  setFont(ctx, 800, 9, DISPLAY)
  ctx.fillStyle = theme.ink
  ctx.textAlign = 'right'
  ctx.fillText('flagstats', width - PAD, y)
  const w = ctx.measureText('flagstats').width
  ctx.fillStyle = theme.faint
  setFont(ctx, 600, 8)
  ctx.fillText('hecho con', width - PAD - w - 4, y)
  if (withSponsors) {
    drawSponsors(ctx, { width, height, theme })
    if (note) {
      ctx.textAlign = 'right'
      ctx.fillStyle = theme.faint
      setFont(ctx, 600, 8)
      ctx.fillText(truncateToWidth(ctx, note, width / 2 - PAD - 40), width - PAD, y - 14)
    }
    return height - SPONSOR_FOOTER_H
  }
  if (note) {
    ctx.textAlign = 'left'
    ctx.fillStyle = theme.faint
    ctx.fillText(truncateToWidth(ctx, note, width / 2), PAD, y)
  }
  return height - FOOTER_H
}

// Arma lo común de todas las tarjetas: canvas, fondo, encabezado y pie.
// Regresa { canvas, ctx, theme, top, bottom } para que cada tarjeta dibuje
// su contenido entre top y bottom.
export function startCard({ width, height, scale, backgroundMode, bgImg, accent, league, leagueLogoImg, title, subtitle, aside, dateBadge, footerNote }) {
  const { canvas, ctx } = createExportCanvas(width, height, scale)
  const theme = getTheme(backgroundMode)
  drawBackground(ctx, { width, height, backgroundMode, bgImg, theme })
  const top = drawHeader(ctx, { width, theme, accent, league, leagueLogoImg, title, subtitle, aside, dateBadge })
  const bottom = drawFooter(ctx, { width, height, theme, note: footerNote })
  return { canvas, ctx, theme, top, bottom }
}

const MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
const DAYS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB']

// "2026-12-14" → { day: 'DOM', num: '14', month: 'DIC' } sin pasar por
// UTC (new Date('YYYY-MM-DD') caería un día antes en México).
export function splitDate(iso) {
  if (!iso) return null
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return null
  const date = new Date(y, m - 1, d)
  return { day: DAYS[date.getDay()], num: String(d), month: MONTHS[m - 1] }
}

// Marcador con el estilo de números de la liga: sólido, contorno o el
// ganador en el color de victoria.
export function drawScore(ctx, text, x, y, color, isWinner, size) {
  if (identity.numberStyle === 'contorno') {
    drawHollowText(ctx, text, x, y, color, Math.max(1.2, size / 30))
    return
  }
  if (identity.numberStyle === 'color' && isWinner) {
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.28)'
    ctx.fillText(text, x, y + Math.max(1, size / 22))
    ctx.fillStyle = identity.victory
    ctx.fillText(text, x, y)
    ctx.restore()
    return
  }
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

// Bloque "versus": dos mitades con el color de cada equipo, nombres arriba
// y marcador gigante pegado al centro (o la hora si aún no se juega).
// Lo usan el partido destacado de la jornada y la imagen de un partido.
export function drawVersus(ctx, { x, y, w, h, game, mvpName = null, scoreSize = 62, nameSize = 16 }) {
  const half = w / 2
  const localC = isValidHex(game.local_team?.primary_color) ? game.local_team.primary_color : '#2A2A30'
  const visitC = isValidHex(game.visit_team?.primary_color) ? game.visit_team.primary_color : '#55555F'
  const finished = game.status === 'Terminado' || (game.status === 'Por aprobar' && game.local_points != null)
  const winner = !finished ? null
    : game.local_points > game.visit_points ? 'local'
    : game.visit_points > game.local_points ? 'visit' : 'tie'

  ctx.save()
  roundedRectPath(ctx, x, y, w, h, 14)
  ctx.clip()
  ctx.fillStyle = localC
  ctx.fillRect(x, y, half, h)
  ctx.fillStyle = visitC
  ctx.fillRect(x + half, y, half, h)
  ctx.restore()

  const localFg = contrastOn(localC)
  const visitFg = contrastOn(visitC)
  const nameMax = half - 24
  const nameY = y + 10 + nameSize

  ctx.textAlign = 'left'
  ctx.fillStyle = localFg
  fitText(ctx, game.local_team?.name || '', nameMax, { max: nameSize, min: 10 })
  ctx.fillText(truncateToWidth(ctx, game.local_team?.name || '', nameMax), x + 12, nameY)
  ctx.textAlign = 'right'
  ctx.fillStyle = visitFg
  fitText(ctx, game.visit_team?.name || '', nameMax, { max: nameSize, min: 10 })
  ctx.fillText(truncateToWidth(ctx, game.visit_team?.name || '', nameMax), x + w - 12, nameY)

  const scoreY = y + h - (mvpName ? 30 : 14)
  if (finished) {
    setFont(ctx, 800, scoreSize, DISPLAY)
    ctx.globalAlpha = winner === 'visit' ? 0.6 : 1
    ctx.textAlign = 'right'
    drawScore(ctx, String(game.local_points ?? 0), x + half - 12, scoreY, localFg, winner === 'local', scoreSize)
    ctx.globalAlpha = winner === 'local' ? 0.6 : 1
    ctx.textAlign = 'left'
    drawScore(ctx, String(game.visit_points ?? 0), x + half + 12, scoreY, visitFg, winner === 'visit', scoreSize)
    ctx.globalAlpha = 1
  } else {
    setFont(ctx, 800, Math.round(scoreSize * 0.5), DISPLAY)
    ctx.fillStyle = localFg
    ctx.textAlign = 'right'
    ctx.fillText((game.hour || '').slice(0, 5) || 'VS', x + half - 10, scoreY - 6)
    ctx.fillStyle = visitFg
    ctx.textAlign = 'left'
    ctx.fillText('VS', x + half + 10, scoreY - 6)
  }

  if (mvpName) {
    setFont(ctx, 700, 9)
    const label = `MVP · ${mvpName}`
    const lw = Math.min(ctx.measureText(label).width + 20, w - 40)
    const ly = y + h - 22
    fillRounded(ctx, x + half - lw / 2, ly, lw, 17, 8.5, 'rgba(14,14,16,0.82)')
    ctx.fillStyle = '#FFFFFF'
    ctx.textAlign = 'center'
    ctx.fillText(truncateToWidth(ctx, label, lw - 16), x + half, ly + 12)
  }
  return winner
}

// Envuelve un texto en hasta maxLines renglones (el último se recorta).
export function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  words.forEach(word => {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth || !current) current = test
    else { lines.push(current); current = word }
  })
  if (current) lines.push(current)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = truncateToWidth(ctx, lines.slice(maxLines - 1).join(' '), maxWidth)
  return kept
}
