import { EXPORT_FORMATS } from './exportCardConfig'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, fitText, truncateToWidth,
  drawTracked, drawHollowText, fillRounded, hline, teamColor
} from './exportKit'

// Mejoras · D1 — Imagen de récords de la Historia: los récords de todos los
// tiempos, o el salón de la fama de una estadística (top 5 / top 10).

function drawRecords(ctx, { x, y, w, end, theme, accent, records }) {
  const rowH = Math.min(70, (end - y) / Math.max(1, records.length))
  records.forEach((r, i) => {
    const top = y + i * rowH
    const compact = rowH < 52
    setFont(ctx, 700, 7.5)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'left'
    drawTracked(ctx, r.label.toUpperCase(), x, top + 12, 1)

    setFont(ctx, 800, compact ? 22 : 30, DISPLAY)
    const valueW = ctx.measureText(r.value).width
    ctx.fillStyle = accent
    ctx.textAlign = 'right'
    ctx.fillText(r.value, x + w, top + (compact ? 30 : 40))

    ctx.fillStyle = theme.ink
    ctx.textAlign = 'left'
    const whoMax = w - valueW - 14
    fitText(ctx, r.who, whoMax, { max: compact ? 13 : 16, min: 10 })
    ctx.fillText(truncateToWidth(ctx, r.who, whoMax), x, top + (compact ? 28 : 32))
    if (!compact && r.detail) {
      setFont(ctx, 500, 8.5)
      ctx.fillStyle = theme.muted
      ctx.fillText(truncateToWidth(ctx, r.detail, whoMax), x, top + 46)
    }
    if (i < records.length - 1) hline(ctx, x, x + w, top + rowH - 4, theme.line, 1)
  })
}

function drawFame(ctx, { x, y, w, end, theme, leaders, stat }) {
  const rowH = Math.min(52, (end - y) / Math.max(1, leaders.length))
  leaders.forEach((p, i) => {
    const top = y + i * rowH
    const cy = top + rowH / 2
    const first = i === 0
    if (first) fillRounded(ctx, x - 6, top + 2, w + 12, rowH - 4, 10, theme.ink)
    const ink = first ? theme.bg : theme.ink
    const muted = first ? theme.bg : theme.muted

    const rankSize = Math.max(14, Math.min(26, rowH * 0.5))
    setFont(ctx, 800, rankSize, DISPLAY)
    ctx.textAlign = 'left'
    if (first) {
      ctx.fillStyle = ink
      ctx.fillText(String(i + 1), x + 2, cy + rankSize * 0.36)
    } else {
      drawHollowText(ctx, String(i + 1), x + 2, cy + rankSize * 0.36, theme.muted, 1.1)
    }

    const color = teamColor(p.color, theme)
    fillRounded(ctx, x + 30, cy - Math.min(10, rowH / 2 - 4), 4, Math.min(20, rowH - 8), 2, color)

    const totalSize = Math.max(14, Math.min(28, rowH * 0.55))
    setFont(ctx, 800, totalSize, DISPLAY)
    const total = String(p.totals?.[stat] ?? 0)
    const totalW = ctx.measureText(total).width
    ctx.fillStyle = ink
    ctx.textAlign = 'right'
    ctx.fillText(total, x + w, cy + totalSize * 0.36)

    const nameMax = w - 44 - totalW - 12
    const nameSize = Math.max(10, Math.min(14, rowH * 0.3))
    setFont(ctx, 800, nameSize, DISPLAY)
    ctx.fillStyle = ink
    ctx.textAlign = 'left'
    const withSub = rowH >= 34
    ctx.fillText(truncateToWidth(ctx, `${p.number != null ? `#${p.number} ` : ''}${p.name}`, nameMax), x + 42, withSub ? cy - 1 : cy + nameSize * 0.36)
    if (withSub) {
      setFont(ctx, 500, 8)
      ctx.fillStyle = muted
      ctx.globalAlpha = first ? 0.75 : 1
      ctx.fillText(truncateToWidth(ctx, `${p.teams.join(' → ')} · ${p.seasons} temp.`, nameMax), x + 42, cy + 11)
      ctx.globalAlpha = 1
    }
  })
}

export async function renderRecordsCanvas({
  league,
  mode = 'records',
  records = [],
  leaders = [],
  stat = 'touchdown',
  statLabel = '',
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  scale = 3
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })
  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title: mode === 'fame' ? 'Salón de la fama' : 'Récords',
    subtitle,
    aside: mode === 'fame' ? statLabel : 'De todos los tiempos'
  })
  const x = PAD
  const w = width - PAD * 2
  const y = top + 14
  const end = bottom - 4
  if (mode === 'fame') drawFame(ctx, { x, y, w, end, theme, leaders, stat })
  else drawRecords(ctx, { x, y, w, end, theme, accent: teamColor(baseColor, theme), records })
  return canvas
}
