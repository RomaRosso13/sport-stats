import { EXPORT_FORMATS } from './exportCardConfig'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, truncateToWidth,
  drawTracked, drawVersus, fillRounded, hline, teamColor, splitDate
} from './exportKit'
import { cloneCanvas } from './storyVideo'

// Rediseño 2027 · Fase 5.5 (E2) — Imagen de la jornada.
// Cada partido es un marcador en línea (como ScoreLine en el sitio):
// barrita del color de cada equipo, nombres a los lados, marcador al centro
// y una línea abajo del color del ganador. La fecha va grande junto al
// título y, si hay partido destacado, arriba como bloque con los colores
// de los dos equipos.

const HERO_H = 128

function winnerOf(game) {
  if (game.status !== 'Terminado') return null
  if (game.local_points > game.visit_points) return 'local'
  if (game.visit_points > game.local_points) return 'visit'
  return 'tie'
}

function drawFeatured(ctx, { x, y, w, theme, game, mvpName }) {
  ctx.fillStyle = theme.muted
  setFont(ctx, 700, 8)
  ctx.textAlign = 'left'
  drawTracked(ctx, 'PARTIDO DESTACADO', x, y + 7, 1.1)
  const top = y + 14
  drawVersus(ctx, { x, y: top, w, h: HERO_H, game, mvpName })
  return top + HERO_H + 16
}

function drawRow(ctx, { x, y, w, h, theme, game, mvpName, showMvp }) {
  const winner = winnerOf(game)
  const finished = game.status === 'Terminado'
  const localC = teamColor(game.local_team?.primary_color, theme)
  const visitC = teamColor(game.visit_team?.primary_color, theme)
  const withMvp = showMvp && mvpName && h >= 38
  const cy = y + h / 2 - (withMvp ? 4 : 0)

  // Barritas de color de cada equipo
  const barH = Math.max(6, Math.min(22, h - 14))
  fillRounded(ctx, x, cy - barH / 2, 4, barH, 2, localC)
  fillRounded(ctx, x + w - 4, cy - barH / 2, 4, barH, 2, visitC)

  // Marcador al centro
  const scoreSize = Math.max(14, Math.min(24, h * 0.5))
  setFont(ctx, 800, scoreSize, DISPLAY)
  const center = x + w / 2
  let centerHalf
  ctx.textAlign = 'center'
  if (finished) {
    const l = String(game.local_points ?? 0)
    const v = String(game.visit_points ?? 0)
    const gap = 9
    const lw = ctx.measureText(l).width
    const vw = ctx.measureText(v).width
    ctx.textAlign = 'right'
    ctx.fillStyle = winner === 'visit' ? theme.muted : theme.ink
    ctx.fillText(l, center - gap, cy + scoreSize * 0.35)
    ctx.textAlign = 'left'
    ctx.fillStyle = winner === 'local' ? theme.muted : theme.ink
    ctx.fillText(v, center + gap, cy + scoreSize * 0.35)
    ctx.fillStyle = theme.faint
    ctx.fillRect(center - 3, cy - 0.75, 6, 1.5)
    centerHalf = Math.max(lw, vw) + gap
  } else {
    const label = game.status === 'Por aprobar' ? 'Por aprobar' : game.status === 'Pospuesto' ? 'Pospuesto' : ((game.hour || '').slice(0, 5) || 'vs')
    setFont(ctx, 700, Math.max(10, scoreSize * 0.55))
    ctx.fillStyle = theme.muted
    ctx.fillText(label, center, cy + 4)
    centerHalf = ctx.measureText(label).width / 2
  }

  // Nombres
  const nameSize = Math.max(10, Math.min(15, h * 0.34))
  const nameMax = w / 2 - centerHalf - 22
  ctx.textAlign = 'left'
  setFont(ctx, winner === 'local' ? 800 : 600, nameSize, winner === 'local' ? DISPLAY : undefined)
  ctx.fillStyle = winner && winner !== 'local' && winner !== 'tie' ? theme.muted : theme.ink
  ctx.fillText(truncateToWidth(ctx, game.local_team?.name || '', nameMax), x + 12, cy + nameSize * 0.36)
  ctx.textAlign = 'right'
  setFont(ctx, winner === 'visit' ? 800 : 600, nameSize, winner === 'visit' ? DISPLAY : undefined)
  ctx.fillStyle = winner && winner !== 'visit' && winner !== 'tie' ? theme.muted : theme.ink
  ctx.fillText(truncateToWidth(ctx, game.visit_team?.name || '', nameMax), x + w - 12, cy + nameSize * 0.36)

  if (withMvp) {
    setFont(ctx, 600, 8.5)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'center'
    ctx.fillText(truncateToWidth(ctx, `MVP · ${mvpName}`, w * 0.6), center, y + h - 7)
  }

  // Línea del ganador (o divisor gris si no hay ganador)
  if (winner === 'local' || winner === 'visit') {
    hline(ctx, x, x + w, y + h, winner === 'local' ? localC : visitC, 2)
  } else {
    hline(ctx, x, x + w, y + h, theme.line, 1)
  }
}

export async function renderJornadaCanvas({
  league,
  matchday,
  featuredMatchId = null,
  mvpByMatch = {},
  showMvp = true,
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  scale = 3,
  animate = false
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const games = matchday?.games || []
  const featured = featuredMatchId ? games.find(g => String(g.id) === String(featuredMatchId)) : null
  const rest = featured ? games.filter(g => g !== featured) : games

  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })

  const firstDate = matchday?.date || games.find(g => g.date)?.date
  const d = splitDate(firstDate)
  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title: matchday?.name || 'Jornada',
    subtitle,
    dateBadge: d ? { num: d.num, top: `${d.day} · ${d.month}` } : null,
    footerNote: `${games.length} partido${games.length === 1 ? '' : 's'}`
  })

  const x = PAD
  const w = width - PAD * 2
  let y = top + 12
  // Mejoras · D4 — base sin contenido y bloques para la historia animada.
  const base = animate ? cloneCanvas(canvas) : null
  const items = []

  if (featured) {
    const start = y
    y = drawFeatured(ctx, { x, y, w, theme, game: featured, mvpName: showMvp ? mvpByMatch[featured.id]?.name : null })
    items.push({ x: 0, y: start - 2, w: width, h: y - start })
  }

  if (rest.length) {
    const avail = bottom - y - 4
    // Sin piso mínimo: con muchas filas se encogen, nunca se desbordan.
    const rowH = Math.min(52, avail / rest.length)
    rest.forEach((game, i) => {
      drawRow(ctx, { x, y: y + i * rowH, w, h: rowH, theme, game, mvpName: mvpByMatch[game.id]?.name, showMvp })
      items.push({ x: 0, y: y + i * rowH, w: width, h: rowH + 1.5 })
    })
  }

  if (animate) canvas.fsAnim = { base, items, scale }
  return canvas
}
