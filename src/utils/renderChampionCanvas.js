import { EXPORT_FORMATS } from './exportCardConfig'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, truncateToWidth, drawTracked,
  drawHollowText, roundedRectPath, contrastOn, wrapLines
} from './exportKit'
import { isValidHex } from './colorMath'

// Rediseño 2027 · Fase 5.5 (E5) — Imagen del campeón.
// Un bloque enorme del color del equipo campeón con su nombre gigante, un
// "1" hueco de fondo y el marcador de la final abajo.

export async function renderChampionCanvas({
  league,
  champion,
  finalMatch = null,
  bracketLabel = '',
  seasonName = '',
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  scale = 3
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })

  const { canvas, ctx, bottom, top } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title: 'Campeones', subtitle,
    aside: bracketLabel && bracketLabel !== 'Playoffs' ? bracketLabel : null
  })

  const color = isValidHex(champion?.primary_color) ? champion.primary_color : '#0E0E10'
  const fg = contrastOn(color)
  const x = PAD
  const w = width - PAD * 2
  const y = top + 14
  const h = bottom - y - 6

  ctx.save()
  roundedRectPath(ctx, x, y, w, h, 18)
  ctx.clip()
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)

  // "1" hueco gigante de fondo, cortado por la orilla
  setFont(ctx, 800, h * 1.25, DISPLAY)
  ctx.textAlign = 'right'
  ctx.globalAlpha = 0.22
  drawHollowText(ctx, '1', x + w + h * 0.08, y + h * 1.02, fg, 2.5)
  ctx.globalAlpha = 1
  ctx.restore()

  const ix = x + 18
  const iw = w - 36

  ctx.fillStyle = fg
  setFont(ctx, 700, 9)
  ctx.textAlign = 'left'
  drawTracked(ctx, ['CAMPEÓN', seasonName?.toUpperCase()].filter(Boolean).join(' · '), ix, y + 26, 1.4)

  // Nombre gigante en hasta 3 renglones
  let size = format === 'story' ? 64 : 52
  let lines
  for (;;) {
    setFont(ctx, 800, size, DISPLAY)
    lines = wrapLines(ctx, champion?.name || '', iw, 3)
    const fits = lines.every(l => ctx.measureText(l).width <= iw) && lines.length * size * 0.92 <= h - 90
    if (fits || size <= 22) break
    size -= 2
  }
  const blockH = lines.length * size * 0.92
  let ly = y + (h - blockH) / 2 + size * 0.75
  ctx.fillStyle = fg
  lines.forEach(line => {
    ctx.fillText(line, ix, ly)
    ly += size * 0.92
  })

  // Marcador de la final
  if (finalMatch && finalMatch.status === 'Terminado') {
    const champIsLocal = String(finalMatch.local_team?.id) === String(champion?.id)
    const own = champIsLocal ? finalMatch.local_points : finalMatch.visit_points
    const rival = champIsLocal ? finalMatch.visit_team : finalMatch.local_team
    const other = champIsLocal ? finalMatch.visit_points : finalMatch.local_points
    setFont(ctx, 800, 22, DISPLAY)
    const score = `${own}–${other}`
    ctx.fillText(score, ix, y + h - 18)
    const sw = ctx.measureText(score).width
    setFont(ctx, 600, 10)
    ctx.globalAlpha = 0.85
    ctx.fillText(truncateToWidth(ctx, `en la final vs ${rival?.name || ''}`, iw - sw - 10), ix + sw + 10, y + h - 20)
    ctx.globalAlpha = 1
  }

  return canvas
}
