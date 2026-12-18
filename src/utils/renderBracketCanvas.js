import { EXPORT_FORMATS } from './exportCardConfig'
import { bracketColumns } from './exportHelpers'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, truncateToWidth,
  drawTracked, fillRounded, roundedRectPath, teamColor, contrastOn
} from './exportKit'
import { isValidHex } from './colorMath'

// Mejoras · D1 — Cuadro de playoffs: una columna por ronda (Cuartos →
// Semifinal → Final), cada llave con los dos equipos y su marcador, líneas
// que unen cada par con la llave siguiente y el campeón al final. Las
// rondas que aún no existen salen como "Por definir".

function winnerSide(m) {
  if (!m || m.status !== 'Terminado') return null
  if (m.local_points > m.visit_points) return 'local'
  if (m.visit_points > m.local_points) return 'visit'
  return null
}

function drawTeamLine(ctx, { x, y, w, h, team, points, state, theme, finished }) {
  const color = teamColor(team?.primary_color, theme)
  fillRounded(ctx, x + 6, y + h / 2 - Math.min(7, h / 2 - 3), 3, Math.min(14, h - 6), 1.5, team ? color : theme.line)
  const nameSize = Math.max(8, Math.min(12, h * 0.55))
  setFont(ctx, state === 'win' ? 800 : 600, nameSize, state === 'win' ? DISPLAY : undefined)
  ctx.fillStyle = !team ? theme.faint : state === 'lose' ? theme.muted : theme.ink
  ctx.textAlign = 'left'
  const scoreW = finished ? 22 : 0
  ctx.fillText(truncateToWidth(ctx, team?.name || 'Por definir', w - 18 - scoreW), x + 14, y + h / 2 + nameSize * 0.36)
  if (finished) {
    setFont(ctx, 800, nameSize + 1, DISPLAY)
    ctx.textAlign = 'right'
    ctx.fillStyle = state === 'lose' ? theme.muted : theme.ink
    ctx.fillText(String(points ?? 0), x + w - 8, y + h / 2 + nameSize * 0.38)
  }
}

function drawSlot(ctx, { x, y, w, h, match, theme }) {
  roundedRectPath(ctx, x, y, w, h, 8)
  ctx.fillStyle = theme.soft
  ctx.fill()
  const win = winnerSide(match)
  const finished = match?.status === 'Terminado'
  const half = h / 2
  drawTeamLine(ctx, { x, y, w, h: half, team: match?.local_team, points: match?.local_points, state: win ? (win === 'local' ? 'win' : 'lose') : null, theme, finished })
  drawTeamLine(ctx, { x, y: y + half, w, h: half, team: match?.visit_team, points: match?.visit_points, state: win ? (win === 'visit' ? 'win' : 'lose') : null, theme, finished })
  ctx.fillStyle = theme.line
  ctx.fillRect(x + 8, y + half - 0.5, w - 16, 1)
}

export async function renderBracketCanvas({
  league,
  matchesByStage = {},
  champion = null,
  bracketLabel = '',
  format = 'story',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  scale = 3
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const cols = bracketColumns(matchesByStage)
  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })

  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title: bracketLabel ? `Playoffs · ${bracketLabel}` : 'Playoffs',
    subtitle
  })

  const x0 = PAD
  const w = width - PAD * 2
  let y0 = top + 12
  let end = bottom - 6

  // Campeón abajo, en una franja con su color
  if (champion) {
    const bandH = 46
    const bg = isValidHex(champion.primary_color) ? champion.primary_color : '#0E0E10'
    const fg = contrastOn(bg)
    fillRounded(ctx, x0, end - bandH, w, bandH, 12, bg)
    ctx.fillStyle = fg
    setFont(ctx, 700, 8)
    ctx.textAlign = 'left'
    drawTracked(ctx, 'CAMPEÓN', x0 + 14, end - bandH + 17, 1.2)
    setFont(ctx, 800, 18, DISPLAY)
    ctx.fillText(truncateToWidth(ctx, champion.name || '', w - 28), x0 + 14, end - 11)
    end -= bandH + 12
  }

  if (!cols.length) {
    setFont(ctx, 600, 11)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'center'
    ctx.fillText('Aún no hay partidos de playoffs', width / 2, (y0 + end) / 2)
    return canvas
  }

  // Etiquetas de ronda
  const gap = 12
  const colW = (w - gap * (cols.length - 1)) / cols.length
  setFont(ctx, 700, 7.5)
  ctx.fillStyle = theme.muted
  cols.forEach((col, i) => {
    ctx.textAlign = 'left'
    drawTracked(ctx, col.label.toUpperCase(), x0 + i * (colW + gap), y0 + 7, 1)
  })
  y0 += 16

  const areaH = end - y0
  const maxSlots = Math.max(...cols.map(c => c.slots.length))
  const slotH = Math.max(28, Math.min(58, areaH / maxSlots - 10))

  const centers = cols.map(col => col.slots.map((_, k) => y0 + (k + 0.5) * (areaH / col.slots.length)))

  // Líneas que unen cada par con la llave siguiente
  ctx.strokeStyle = theme.line
  ctx.lineWidth = 1.5
  cols.forEach((col, i) => {
    if (i === cols.length - 1) return
    const xa = x0 + i * (colW + gap) + colW
    const xb = xa + gap
    centers[i].forEach((cy, k) => {
      const target = centers[i + 1][Math.floor(k / (col.slots.length / cols[i + 1].slots.length || 1))]
      if (target == null) return
      ctx.beginPath()
      ctx.moveTo(xa, cy)
      ctx.lineTo(xa + gap / 2, cy)
      ctx.lineTo(xa + gap / 2, target)
      ctx.lineTo(xb, target)
      ctx.stroke()
    })
  })

  cols.forEach((col, i) => {
    const x = x0 + i * (colW + gap)
    col.slots.forEach((match, k) => {
      drawSlot(ctx, { x, y: centers[i][k] - slotH / 2, w: colW, h: slotH, match, theme })
    })
  })

  return canvas
}
