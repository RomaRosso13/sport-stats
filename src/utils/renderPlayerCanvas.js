import { EXPORT_FORMATS } from './exportCardConfig'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, fitText, truncateToWidth,
  drawTracked, drawHollowText, hline, teamColor
} from './exportKit'

// Rediseño 2027 · Fase 5.5 (E5) — Imagen de un jugador.
// Dorsal gigante del color de su equipo, nombre y equipo; abajo sus
// números de la temporada con su lugar en la categoría.

export async function renderPlayerCanvas({
  league,
  player,
  stats = {},
  ranks = {},
  statSections = [],
  attendanceRate = null,
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  scale = 3
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })
  const team = player?.team

  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title: 'Ficha del jugador', subtitle,
    footerNote: attendanceRate != null ? `Asistencia ${attendanceRate}%` : null
  })

  const x = PAD
  const w = width - PAD * 2
  const right = x + w
  const story = format === 'story'
  const color = teamColor(team?.primary_color, theme)

  // --- Dorsal + nombre ---
  const heroH = story ? 230 : 128
  const y = top + 6
  const dorsal = player?.number != null && player.number !== '' ? String(player.number) : null
  const numText = dorsal ?? '00'
  setFont(ctx, 800, story ? 200 : heroH * 0.95, DISPLAY)
  ctx.textAlign = 'left'
  const numW = Math.min(ctx.measureText(numText).width, story ? w : w * 0.46)
  const numY = story ? y + 170 : y + heroH - 8
  if (dorsal) {
    ctx.fillStyle = color
    ctx.fillText(numText, x - 3, numY, story ? w : w * 0.46)
  } else {
    drawHollowText(ctx, numText, x - 3, numY, color, 2)
  }

  const tx = story ? x : x + numW + 14
  const tw = right - tx
  const ty = story ? numY + 10 : y + 26
  ctx.fillStyle = color
  setFont(ctx, 700, 8)
  ctx.textAlign = 'left'
  drawTracked(ctx, [team?.category?.type, player?.position].filter(Boolean).join(' · ').toUpperCase() || 'JUGADOR', tx, ty, 1.2)

  ctx.fillStyle = theme.ink
  const nameSize = fitText(ctx, player?.name || '', tw, { max: story ? 34 : 24, min: 13 })
  ctx.fillText(truncateToWidth(ctx, player?.name || '', tw), tx, ty + 6 + nameSize)
  setFont(ctx, 600, 10.5)
  ctx.fillStyle = theme.muted
  ctx.fillText(truncateToWidth(ctx, team?.name || '', tw), tx, ty + 22 + nameSize)

  // --- Números de la temporada ---
  const gy = (story ? ty + 46 + nameSize : y + heroH) + 6
  hline(ctx, x, right, gy, theme.ink, 2)
  const sections = statSections.slice(0, 4)
  const cols = 2
  const rowsN = Math.ceil(sections.length / cols)
  const cellW = w / cols
  const cellH = Math.min(story ? 110 : 80, (bottom - gy - 4) / Math.max(rowsN, 1))
  sections.forEach(({ key, label }, i) => {
    const cx = x + (i % cols) * cellW
    const cy = gy + Math.floor(i / cols) * cellH
    if (i % cols === 1) {
      ctx.fillStyle = theme.line
      ctx.fillRect(cx - 0.5, cy + 10, 1, cellH - 20)
    }
    if (i >= cols) hline(ctx, x, right, cy, theme.line, 1)
    const px = cx + (i % cols === 1 ? 14 : 0)
    const valSize = Math.min(story ? 54 : 36, cellH * 0.48)
    setFont(ctx, 800, valSize, DISPLAY)
    ctx.fillStyle = theme.ink
    ctx.textAlign = 'left'
    ctx.fillText(String(stats[key] ?? 0), px, cy + 8 + valSize * 0.85)
    setFont(ctx, 600, 9.5)
    ctx.fillStyle = theme.muted
    ctx.fillText(truncateToWidth(ctx, label, cellW - 20), px, cy + 8 + valSize * 0.85 + 14)
    const r = ranks[key]
    if (r) {
      setFont(ctx, 700, 9)
      ctx.fillStyle = r.rank === 1 ? baseColor : theme.faint
      ctx.fillText(r.rank === 1 ? `Líder de ${r.total}` : `#${r.rank} de ${r.total}`, px, cy + 8 + valSize * 0.85 + 27)
    }
  })

  return canvas
}
