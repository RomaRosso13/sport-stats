import { calculateTeamGameLog } from './calculateTeamGameLog'
import { EXPORT_FORMATS } from './exportCardConfig'
import { formatRowStat } from './standingsExport'
import {
  PAD, DISPLAY, prepareExport, startCard, setFont, truncateToWidth,
  drawTracked, drawHollowText, fillRounded, hline, teamColor, contrastOn
} from './exportKit'
import { isValidHex } from './colorMath'

// Rediseño 2027 · Fase 5.5 (E3) — Imagen de la tabla de posiciones.
// Posición en números grandes (podio relleno, el resto hueco), una franja
// del color de cada equipo y el líder resaltado con todo el renglón de su
// color.

const FULL_COLS = [
  { key: 'pj', label: 'PJ' },
  { key: 'g', label: 'G' },
  { key: 'e', label: 'E' },
  { key: 'p', label: 'P' },
  { key: 'puntos', label: 'PTS' }
]
const COL_W = 24
const STAT_LABELS = { record: 'RÉCORD', diff: 'DIF', form: 'RACHA' }
const FORM_COLORS = { G: '#15803D', P: '#DC2626', E: '#D97706' }

export async function renderStandingsCanvas({
  league,
  rows,
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  statKey = 'record',
  tableStyle = 'compact',
  subtitle = '',
  showMedals = true,
  matchdays = [],
  scale = 3
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })

  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title: 'Tabla de posiciones',
    subtitle,
    footerNote: `${rows.length} equipo${rows.length === 1 ? '' : 's'}`
  })

  const x = PAD
  const w = width - PAD * 2
  const right = x + w
  const full = tableStyle === 'full'

  // Encabezado de columnas
  let y = top + 16
  ctx.fillStyle = theme.muted
  setFont(ctx, 700, 7.5)
  if (full) {
    FULL_COLS.forEach((col, i) => {
      const cx = right - (FULL_COLS.length - 1 - i) * COL_W - COL_W / 2
      drawTracked(ctx, col.label, cx, y, 0.8, 'center')
    })
  } else {
    drawTracked(ctx, STAT_LABELS[statKey] || '', right, y, 0.8, 'right')
  }
  drawTracked(ctx, 'EQUIPO', x + 40, y, 0.8)
  y += 6

  const avail = bottom - y - 4
  const rowH = Math.min(40, avail / Math.max(rows.length, 1))
  const statsW = full ? FULL_COLS.length * COL_W : 64

  rows.forEach((row, i) => {
    const rank = i + 1
    const ry = y + i * rowH
    const cy = ry + rowH / 2
    const isLeader = showMedals && rank === 1
    const raw = isValidHex(row.color) ? row.color : null
    const leaderBg = raw || baseColor
    const fg = isLeader ? contrastOn(leaderBg) : theme.ink
    const sub = isLeader ? fg : theme.muted

    if (isLeader) {
      fillRounded(ctx, x - 8, ry + 1, w + 16, rowH - 2, 10, leaderBg)
    } else if (i > 0 && !(showMedals && i === 1)) {
      hline(ctx, x, right, ry, theme.line, 1)
    }

    // Número de posición
    const numSize = Math.max(12, Math.min(26, rowH * 0.62))
    setFont(ctx, 800, numSize, DISPLAY)
    ctx.textAlign = 'left'
    const numY = cy + numSize * 0.35
    if (isLeader || (showMedals && rank <= 3)) {
      ctx.fillStyle = fg
      ctx.fillText(String(rank), x, numY)
    } else {
      drawHollowText(ctx, String(rank), x, numY, theme.muted, Math.max(0.8, numSize / 22))
    }

    // Franja del color del equipo
    const stripeH = Math.max(6, rowH - 12)
    if (!isLeader) fillRounded(ctx, x + 32, cy - stripeH / 2, 5, stripeH, 2.5, teamColor(row.color, theme))

    // Datos a la derecha
    ctx.textAlign = 'center'
    if (full) {
      FULL_COLS.forEach((col, ci) => {
        const cx = right - (FULL_COLS.length - 1 - ci) * COL_W - COL_W / 2
        const isPts = col.key === 'puntos'
        setFont(ctx, isPts ? 800 : 600, isPts ? Math.min(15, rowH * 0.42) : Math.min(11, rowH * 0.34), isPts ? DISPLAY : undefined)
        ctx.fillStyle = isPts ? fg : sub
        ctx.fillText(String(row[col.key] ?? 0), cx, cy + 4)
      })
    } else if (statKey === 'form') {
      const games = calculateTeamGameLog(row.equipo, matchdays).slice(-5)
      const dot = Math.min(4, rowH * 0.12)
      games.forEach((g, gi) => {
        const dx = right - dot - (games.length - 1 - gi) * (dot * 2 + 4)
        ctx.beginPath()
        ctx.arc(dx, cy, dot, 0, Math.PI * 2)
        ctx.fillStyle = isLeader ? fg : FORM_COLORS[g.result] || theme.faint
        ctx.globalAlpha = isLeader && g.result !== 'G' ? 0.45 : 1
        ctx.fill()
        ctx.globalAlpha = 1
      })
      if (games.length === 0) {
        setFont(ctx, 600, 11)
        ctx.fillStyle = sub
        ctx.textAlign = 'right'
        ctx.fillText('—', right, cy + 4)
      }
    } else {
      setFont(ctx, 800, Math.min(15, rowH * 0.42), DISPLAY)
      ctx.fillStyle = fg
      ctx.textAlign = 'right'
      ctx.fillText(formatRowStat(row, statKey), right, cy + 5)
    }

    // Nombre
    const nameSize = Math.max(10, Math.min(16, rowH * 0.42))
    setFont(ctx, rank <= 3 ? 800 : 700, nameSize, DISPLAY)
    ctx.fillStyle = fg
    ctx.textAlign = 'left'
    const nameX = x + 44
    ctx.fillText(truncateToWidth(ctx, row.equipo, right - statsW - 10 - nameX), nameX, cy + nameSize * 0.36)
  })

  return canvas
}
