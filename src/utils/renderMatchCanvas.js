import { EXPORT_FORMATS } from './exportCardConfig'
import {
  PAD, prepareExport, startCard, setFont, truncateToWidth, drawTracked,
  drawVersus, fillRounded, hline, teamColor, splitDate
} from './exportKit'

// Rediseño 2027 · Fase 5.5 (E5) — Imagen de un partido.
// Arriba el bloque versus con los colores de los equipos y el marcador
// gigante; abajo los destacados de cada equipo en dos columnas.

// Por equipo: jugadores con algo registrado, ordenados por total, con su
// línea de números ("2 Touchdowns · 1 Sacks").
export function buildPerformers(stats, teamId, statSections) {
  const byPlayer = {}
  stats
    .filter(row => String(row.team_id) === String(teamId) && row.player)
    .forEach(row => {
      const id = row.player.id
      if (!byPlayer[id]) byPlayer[id] = { id, name: row.player.name, number: row.player.number, total: 0, values: {} }
      statSections.forEach(({ key }) => {
        const v = row[key] || 0
        byPlayer[id].values[key] = (byPlayer[id].values[key] || 0) + v
        byPlayer[id].total += v
      })
    })
  return Object.values(byPlayer)
    .filter(p => p.total > 0)
    .sort((a, b) => b.total - a.total)
    .map(p => ({
      ...p,
      line: statSections.filter(s => p.values[s.key] > 0).map(s => `${p.values[s.key]} ${s.label}`).join(' · ')
    }))
}

function drawColumn(ctx, { x, y, w, bottom, theme, team, performers }) {
  const color = teamColor(team?.primary_color, theme)
  fillRounded(ctx, x, y, w, 4, 2, color)
  setFont(ctx, 700, 8)
  ctx.fillStyle = theme.muted
  ctx.textAlign = 'left'
  drawTracked(ctx, truncateToWidth(ctx, (team?.name || '').toUpperCase(), w - 10), x, y + 18, 1)

  let cy = y + 28
  const rowH = 30
  if (!performers.length) {
    setFont(ctx, 500, 10)
    ctx.fillStyle = theme.faint
    ctx.fillText('Sin estadísticas registradas', x, cy + 12)
    return
  }
  const fit = Math.max(1, Math.floor((bottom - cy) / rowH))
  performers.slice(0, fit).forEach((p, i) => {
    if (i > 0) hline(ctx, x, x + w, cy, theme.line, 1)
    setFont(ctx, 700, 11.5)
    ctx.fillStyle = theme.ink
    const label = p.number != null ? `#${p.number} ${p.name}` : p.name
    ctx.fillText(truncateToWidth(ctx, label, w), x, cy + 13)
    setFont(ctx, 500, 9)
    ctx.fillStyle = theme.muted
    ctx.fillText(truncateToWidth(ctx, p.line, w), x, cy + 25)
    cy += rowH
  })
}

export async function renderMatchCanvas({
  league,
  match,
  title = 'Resultado final',
  stats = [],
  statSections = [],
  mvpName = null,
  showPerformers = true,
  format = 'square',
  backgroundMode = 'light',
  baseColor = '#2563EB',
  backgroundImageUrl = null,
  subtitle = '',
  scale = 3
}) {
  const { width, height } = EXPORT_FORMATS[format]
  const { leagueLogoImg, bgImg } = await prepareExport({ league, backgroundMode, backgroundImageUrl })
  const d = splitDate(match?.date)
  const venue = [match?.branch?.name, match?.field?.name].filter(Boolean).join(' · ')

  const { canvas, ctx, theme, top, bottom } = startCard({
    width, height, scale, backgroundMode, bgImg, accent: baseColor, league, leagueLogoImg,
    title, subtitle,
    dateBadge: d ? { num: d.num, top: `${d.day} · ${d.month}` } : null,
    footerNote: venue
  })

  const x = PAD
  const w = width - PAD * 2
  const story = format === 'story'
  const local = buildPerformers(stats, match.local_team?.id, statSections)
  const visit = buildPerformers(stats, match.visit_team?.id, statSections)
  const withPerformers = showPerformers && (local.length || visit.length)

  const heroH = withPerformers
    ? (story ? 200 : 126)
    : bottom - top - 28
  const y = top + 14
  drawVersus(ctx, {
    x, y, w, h: heroH, game: match, mvpName,
    scoreSize: withPerformers ? (story ? 84 : 62) : 96,
    nameSize: withPerformers ? 16 : 20
  })

  if (withPerformers) {
    const colY = y + heroH + 16
    const gap = 16
    const colW = (w - gap) / 2
    drawColumn(ctx, { x, y: colY, w: colW, bottom, theme, team: match.local_team, performers: local })
    drawColumn(ctx, { x: x + colW + gap, y: colY, w: colW, bottom, theme, team: match.visit_team, performers: visit })
  }

  return canvas
}
