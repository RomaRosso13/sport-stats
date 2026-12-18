import { EXPORT_FORMATS } from './exportCardConfig'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, truncateToWidth,
  drawHollowText, fillRounded, hline, teamColor
} from './exportKit'

// Mejoras · C3 — Imagen del ranking de poder: lugar, flecha de movimiento,
// franja del color del equipo, récord y puntaje.

const UP = '#16A34A'
const DOWN = '#DC2626'

export async function renderPowerRankingCanvas({
  league,
  rows = [],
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
    title: 'Ranking de poder',
    subtitle,
    aside: 'Puntaje 0–100'
  })

  const x = PAD
  const w = width - PAD * 2
  const y0 = top + 10
  const rowH = Math.min(40, (bottom - y0 - 4) / Math.max(1, rows.length))
  const top1 = rows[0]?.score || 100

  rows.forEach((r, i) => {
    const y = y0 + i * rowH
    const cy = y + rowH / 2
    const color = teamColor(r.team?.primary_color, theme)

    const rankSize = Math.max(12, Math.min(22, rowH * 0.55))
    setFont(ctx, 800, rankSize, DISPLAY)
    ctx.textAlign = 'left'
    if (i < 3) {
      ctx.fillStyle = theme.ink
      ctx.fillText(String(r.rank), x, cy + rankSize * 0.36)
    } else {
      drawHollowText(ctx, String(r.rank), x, cy + rankSize * 0.36, theme.muted, 1)
    }

    // Movimiento
    setFont(ctx, 800, Math.max(7, Math.min(9, rowH * 0.24)))
    const mv = r.move
    ctx.fillStyle = mv == null ? theme.faint : mv > 0 ? UP : mv < 0 ? DOWN : theme.faint
    ctx.fillText(mv == null ? 'NUEVO' : mv === 0 ? '–' : `${mv > 0 ? '▲' : '▼'}${Math.abs(mv)}`, x + 28, cy + 3)

    fillRounded(ctx, x + 60, cy - Math.min(11, rowH / 2 - 3), 4, Math.min(22, rowH - 6), 2, color)

    // Puntaje a la derecha
    const scoreSize = Math.max(11, Math.min(18, rowH * 0.45))
    setFont(ctx, 800, scoreSize, DISPLAY)
    ctx.textAlign = 'right'
    ctx.fillStyle = theme.ink
    const scoreText = Number(r.score).toFixed(1)
    ctx.fillText(scoreText, x + w, cy + scoreSize * 0.36)
    const scoreW = ctx.measureText(scoreText).width

    // Nombre + récord
    const nameX = x + 72
    const nameMax = w - 72 - scoreW - 14
    const nameSize = Math.max(9, Math.min(14, rowH * 0.34))
    const withSub = rowH >= 30
    setFont(ctx, 800, nameSize, DISPLAY)
    ctx.textAlign = 'left'
    ctx.fillStyle = theme.ink
    ctx.fillText(truncateToWidth(ctx, r.team?.name || '', nameMax), nameX, withSub ? cy - 1 : cy + nameSize * 0.36)
    if (withSub) {
      setFont(ctx, 600, 7.5)
      ctx.fillStyle = theme.muted
      const rec = r.e ? `${r.g}–${r.p}–${r.e}` : `${r.g}–${r.p}`
      const diff = `${r.diffPerGame > 0 ? '+' : ''}${r.diffPerGame}/partido`
      ctx.fillText(truncateToWidth(ctx, `${rec} · ${diff} · ${r.form.join('')}`, nameMax), nameX, cy + 10)
    }

    // Barrita del puntaje
    const barW = Math.max(0, nameMax) * (r.score / top1)
    fillRounded(ctx, nameX, y + rowH - 4, barW, 2, 1, color)
    if (i < rows.length - 1) hline(ctx, x, x + w, y + rowH, theme.line, 0.6)
  })

  return canvas
}
