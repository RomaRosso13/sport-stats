import { EXPORT_FORMATS } from './exportCardConfig'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, fitText, truncateToWidth,
  drawTracked, drawHollowText, fillRounded, hline, teamColor
} from './exportKit'

// Rediseño 2027 · Fase 5.5 (E4) — Imagen de estadísticas individuales.
// El líder arriba con su dorsal gigante en el color de su equipo y su
// número; el resto en ranking con una barra proporcional (también del
// color de su equipo).

function valueOf(row, mode, statKey) {
  if (mode === 'complete') return row.averageRank != null ? row.averageRank : null
  return row[statKey] ?? 0
}

function formatValue(value, mode) {
  if (value == null) return '—'
  return mode === 'complete' ? value.toFixed(1) : String(value)
}

export async function renderPlayerStatsCanvas({
  league,
  rows,
  mode = 'stat',
  statKey,
  statLabel,
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  showMedals = true,
  scale = 3
}) {
  const title = mode === 'complete' ? 'Jugadores más completos' : statLabel
  const unit = mode === 'complete' ? 'lugar promedio' : (statLabel || '').toLowerCase()
  const { width, height } = EXPORT_FORMATS[format]
  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })

  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title, subtitle,
    footerNote: mode === 'complete' ? 'Promedio de su lugar en cada estadística' : null
  })

  const x = PAD
  const w = width - PAD * 2
  const right = x + w
  let y = top

  if (rows.length === 0) {
    setFont(ctx, 600, 12)
    ctx.fillStyle = theme.muted
    ctx.textAlign = 'center'
    ctx.fillText('Aún no hay jugadores con esta estadística', width / 2, (top + bottom) / 2)
    return canvas
  }

  const values = rows.map(r => valueOf(r, mode, statKey))
  const numeric = values.filter(v => v != null)
  const best = mode === 'complete' ? Math.min(...numeric) : Math.max(...numeric)
  const ratio = v => {
    if (v == null || !best) return 0
    return mode === 'complete' ? best / v : v / best
  }

  // --- Líder ---
  const [leader, ...rest] = showMedals ? rows : [null, ...rows]
  if (leader) {
    const heroH = format === 'story' ? 150 : 118
    const color = teamColor(leader.teamColor, theme)
    const dorsal = leader.number != null && leader.number !== '' ? String(leader.number) : null
    const numSize = heroH * 0.92
    setFont(ctx, 800, numSize, DISPLAY)
    ctx.textAlign = 'left'
    const baseY = y + heroH - 12
    const numText = dorsal ?? '00'
    const numW = Math.min(ctx.measureText(numText).width, w * 0.45)
    if (dorsal) {
      ctx.fillStyle = color
      ctx.fillText(numText, x - 2, baseY, w * 0.45)
    } else {
      drawHollowText(ctx, numText, x - 2, baseY, color, 2)
    }

    const tx = x + numW + 14
    const tw = right - tx
    ctx.fillStyle = color
    setFont(ctx, 700, 8)
    drawTracked(ctx, mode === 'complete' ? 'EL MÁS COMPLETO' : 'LÍDER', tx, y + 24, 1.2)

    ctx.fillStyle = theme.ink
    const nameSize = fitText(ctx, leader.name || '', tw, { max: 22, min: 13 })
    ctx.fillText(truncateToWidth(ctx, leader.name || '', tw), tx, y + 28 + nameSize)

    setFont(ctx, 600, 10)
    ctx.fillStyle = theme.muted
    ctx.fillText(truncateToWidth(ctx, leader.team || '', tw), tx, y + 42 + nameSize)

    const value = formatValue(values[0], mode)
    setFont(ctx, 800, 40, DISPLAY)
    ctx.fillStyle = theme.ink
    ctx.fillText(value, tx, baseY)
    const vw = ctx.measureText(value).width
    setFont(ctx, 600, 9.5)
    ctx.fillStyle = theme.muted
    ctx.fillText(truncateToWidth(ctx, unit, tw - vw - 6), tx + vw + 6, baseY)

    y += heroH
    hline(ctx, x, right, y, theme.ink, 2)
    y += 4
  }

  // --- Resto del ranking ---
  const list = rest
  const offset = leader ? 1 : 0
  if (list.length) {
    const avail = bottom - y - 4
    const rowH = Math.min(42, avail / list.length)
    list.forEach((row, i) => {
      const rank = i + 1 + offset
      const ry = y + i * rowH
      const cy = ry + rowH / 2
      const color = teamColor(row.teamColor, theme)
      if (i > 0) hline(ctx, x, right, ry, theme.line, 1)

      const numSize = Math.max(11, Math.min(20, rowH * 0.5))
      setFont(ctx, 800, numSize, DISPLAY)
      ctx.textAlign = 'left'
      drawHollowText(ctx, String(rank), x, cy + numSize * 0.35, theme.muted, Math.max(0.8, numSize / 20))

      const value = formatValue(values[i + offset], mode)
      const valSize = Math.max(11, Math.min(18, rowH * 0.44))
      setFont(ctx, 800, valSize, DISPLAY)
      ctx.fillStyle = theme.ink
      ctx.textAlign = 'right'
      ctx.fillText(value, right, cy + valSize * 0.35)
      const valW = 46

      const nx = x + 30
      const nw = right - valW - nx
      const twoLines = rowH >= 30
      const nameSize = Math.max(10, Math.min(13.5, rowH * 0.34))
      setFont(ctx, 700, nameSize)
      ctx.fillStyle = theme.ink
      ctx.textAlign = 'left'
      const name = truncateToWidth(ctx, row.name || '', nw * 0.62)
      ctx.fillText(name, nx, cy + (twoLines ? -2 : nameSize * 0.36))
      if (row.team) {
        const nameW = ctx.measureText(name).width
        setFont(ctx, 500, Math.max(8, nameSize - 3))
        ctx.fillStyle = theme.muted
        ctx.fillText(truncateToWidth(ctx, row.team, nw - nameW - 8), nx + nameW + 6, cy + (twoLines ? -2 : nameSize * 0.36))
      }

      // Barra proporcional del color del equipo
      const barY = twoLines ? cy + 5 : ry + rowH - 4
      const barH = twoLines ? 5 : 2.5
      fillRounded(ctx, nx, barY, nw, barH, barH / 2, theme.line)
      fillRounded(ctx, nx, barY, Math.max(barH, nw * ratio(values[i + offset])), barH, barH / 2, color)
    })
  }

  return canvas
}
