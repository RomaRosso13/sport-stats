import { EXPORT_FORMATS } from './exportCardConfig'
import { pickMatchOfTheDay } from './exportHelpers'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, truncateToWidth,
  drawTracked, drawVersus, fillRounded, hline, teamColor, splitDate
} from './exportKit'
import { cloneCanvas } from './storyVideo'

// Mejoras · D1 — Previa de la jornada: cada partido con la hora y la cancha
// al centro y, abajo de cada equipo, su lugar y récord. El "partido de la
// jornada" (los dos mejor colocados) sale arriba en grande.

const HERO_H = 112

const recordOf = row => (row ? (row.e ? `${row.g}–${row.p}–${row.e}` : `${row.g}–${row.p}`) : '')
const standingLine = row => (row && row.pj ? [row.lugar ? `${row.lugar}º` : '', recordOf(row)].filter(Boolean).join(' · ') : 'Sin partidos')

function drawRow(ctx, { x, y, w, h, theme, game, standingsById }) {
  const localC = teamColor(game.local_team?.primary_color, theme)
  const visitC = teamColor(game.visit_team?.primary_color, theme)
  const withSub = h >= 34
  const cy = y + h / 2

  const barH = Math.max(6, Math.min(26, h - 12))
  fillRounded(ctx, x, cy - barH / 2, 4, barH, 2, localC)
  fillRounded(ctx, x + w - 4, cy - barH / 2, 4, barH, 2, visitC)

  // Centro: hora grande y cancha abajo
  const center = x + w / 2
  const hour = (game.hour || '').slice(0, 5) || 'vs'
  const hourSize = Math.max(12, Math.min(19, h * 0.4))
  setFont(ctx, 800, hourSize, DISPLAY)
  ctx.fillStyle = theme.ink
  ctx.textAlign = 'center'
  const field = game.field?.name
  const hourY = withSub && field ? cy + hourSize * 0.1 : cy + hourSize * 0.36
  ctx.fillText(hour, center, hourY)
  let centerHalf = ctx.measureText(hour).width / 2
  if (withSub && field) {
    setFont(ctx, 600, 7.5)
    ctx.fillStyle = theme.muted
    const label = truncateToWidth(ctx, field, 70)
    ctx.fillText(label, center, hourY + 10)
    centerHalf = Math.max(centerHalf, ctx.measureText(label).width / 2)
  }

  const nameSize = Math.max(10, Math.min(15, h * 0.3))
  const nameMax = w / 2 - centerHalf - 22
  const nameY = withSub ? cy - 1 : cy + nameSize * 0.36
  ctx.fillStyle = theme.ink
  setFont(ctx, 800, nameSize, DISPLAY)
  ctx.textAlign = 'left'
  ctx.fillText(truncateToWidth(ctx, game.local_team?.name || '', nameMax), x + 12, nameY)
  ctx.textAlign = 'right'
  ctx.fillText(truncateToWidth(ctx, game.visit_team?.name || '', nameMax), x + w - 12, nameY)

  if (withSub) {
    setFont(ctx, 600, 8.5)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'left'
    ctx.fillText(standingLine(standingsById[game.local_team?.id]), x + 12, nameY + 12)
    ctx.textAlign = 'right'
    ctx.fillText(standingLine(standingsById[game.visit_team?.id]), x + w - 12, nameY + 12)
  }

  hline(ctx, x, x + w, y + h, theme.line, 1)
}

export async function renderPreviewCanvas({
  league,
  matchday,
  standingsById = {},
  byeTeams = [],
  featuredMatchId = 'auto',
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  scale = 3,
  animate = false
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const games = (matchday?.games || []).filter(g => g.status !== 'Terminado' && g.status !== 'Por aprobar')
    .sort((a, b) => String(a.hour || '').localeCompare(String(b.hour || '')))
  const featured = featuredMatchId === 'auto'
    ? pickMatchOfTheDay(games, standingsById)
    : featuredMatchId ? games.find(g => String(g.id) === String(featuredMatchId)) : null
  const rest = featured ? games.filter(g => g !== featured) : games

  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })

  const d = splitDate(matchday?.date || games.find(g => g.date)?.date)
  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title: `Previa · ${matchday?.name || 'Jornada'}`,
    subtitle,
    dateBadge: d ? { num: d.num, top: `${d.day} · ${d.month}` } : null,
    footerNote: `${games.length} partido${games.length === 1 ? '' : 's'}`
  })

  const x = PAD
  const w = width - PAD * 2
  let y = top + 12
  let end = bottom - 4
  // Mejoras · D4 — base sin contenido y bloques para la historia animada.
  const base = animate ? cloneCanvas(canvas) : null
  const items = []

  if (byeTeams.length) {
    setFont(ctx, 600, 8.5)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'left'
    const text = `Descansan: ${byeTeams.map(t => t.name).join(', ')}`
    ctx.fillText(truncateToWidth(ctx, text, w), x, end - 2)
    items.push({ x: 0, y: end - 12, w: width, h: 14, last: true })
    end -= 16
  }

  if (featured) {
    ctx.fillStyle = theme.muted
    setFont(ctx, 700, 8)
    ctx.textAlign = 'left'
    drawTracked(ctx, 'PARTIDO DE LA JORNADA', x, y + 7, 1.1)
    const heroTop = y + 14
    drawVersus(ctx, { x, y: heroTop, w, h: HERO_H, game: featured, scoreSize: 54 })
    setFont(ctx, 700, 9)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'left'
    ctx.fillText(standingLine(standingsById[featured.local_team?.id]), x + 2, heroTop + HERO_H + 13)
    ctx.textAlign = 'right'
    ctx.fillText(standingLine(standingsById[featured.visit_team?.id]), x + w - 2, heroTop + HERO_H + 13)
    if (featured.field?.name) {
      ctx.textAlign = 'center'
      ctx.fillText(truncateToWidth(ctx, featured.field.name, w / 3), x + w / 2, heroTop + HERO_H + 13)
    }
    items.unshift({ x: 0, y: heroTop - 16, w: width, h: HERO_H + 34 })
    y = heroTop + HERO_H + 26
  }

  if (rest.length) {
    const rowH = Math.min(50, (end - y) / rest.length)
    rest.forEach((game, i) => {
      drawRow(ctx, { x, y: y + i * rowH, w, h: rowH, theme, game, standingsById })
      items.push({ x: 0, y: y + i * rowH, w: width, h: rowH + 1 })
    })
  } else if (!featured) {
    setFont(ctx, 600, 11)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'center'
    ctx.fillText('No hay partidos por jugar en esta jornada', width / 2, (y + end) / 2)
  }

  if (animate) {
    // "Descansan" entra al final, después de los partidos.
    const ordered = [...items.filter(i => !i.last), ...items.filter(i => i.last)]
    canvas.fsAnim = { base, items: ordered, scale }
  }
  return canvas
}
