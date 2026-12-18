import { renderJornadaCanvas } from './renderJornadaCanvas'
import { renderPreviewCanvas } from './renderPreviewCanvas'
import { renderMatchCanvas } from './renderMatchCanvas'
import { renderStandingsCanvas } from './renderStandingsCanvas'
import { calculateTable } from './calculateTable'
import { calculateMatchMVP } from './calculateMatchMVP'
import { countsForStandings, STAGE_LABELS } from './matchStages'
import { getRecommendedFormat, EXPORT_SCALE } from './exportCardConfig'
import { defaultExportBackground, setExportSponsorsVisible } from './exportKit'
import { isValidHex } from './colorMath'
import { buildZip, slugifyFileName } from './zip'
import { getDivisionsByCategoryId } from '../services/division.service.js'

// Mejoras · D2 — Toda la jornada en un .zip: resultados y/o previa (cuadrado
// e historia), una imagen por partido y la tabla como quedó después de la
// jornada (una por división si hay). Usa los valores recomendados de cada
// imagen: fondo de la liga, color de la liga, con patrocinadores.

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }
const isPlayed = g => g.status === 'Terminado' || g.status === 'Por aprobar'

function canvasToBytes(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async blob => {
      if (!blob) { reject(new Error('No se pudo generar una de las imágenes')); return }
      resolve(new Uint8Array(await blob.arrayBuffer()))
    }, 'image/png')
  })
}

/** Lista de imágenes que lleva el zip (sin dibujarlas todavía). */
export function planJornadaZip(matchday) {
  const games = matchday?.games || []
  const played = games.filter(isPlayed)
  const pending = games.filter(g => !isPlayed(g))
  const plan = []
  if (played.length) {
    plan.push({ kind: 'jornada', format: 'square', name: '01-resultados-cuadrado.png' })
    plan.push({ kind: 'jornada', format: 'story', name: '02-resultados-historia.png' })
  }
  if (pending.length) {
    plan.push({ kind: 'previa', format: 'square', name: '03-previa-cuadrado.png' })
    plan.push({ kind: 'previa', format: 'story', name: '04-previa-historia.png' })
  }
  if (played.some(g => g.status === 'Terminado')) plan.push({ kind: 'tabla', name: 'tabla' })
  games
    .slice()
    .sort((a, b) => String(a.hour || '').localeCompare(String(b.hour || '')))
    .forEach((g, i) => {
      const n = String(i + 1).padStart(2, '0')
      plan.push({
        kind: 'partido',
        match: g,
        name: `partidos/${n}-${slugifyFileName(`${g.local_team?.name} vs ${g.visit_team?.name}`)}.png`
      })
    })
  return plan
}

export async function buildJornadaZip({
  league, category, season, matchday, allMatchdays = [], teams = [],
  mvpByMatch = {}, statsByMatch = {}, statSections = [], standingsById = {}, byeTeams = [],
  onProgress = () => {}
}) {
  const common = {
    backgroundMode: defaultExportBackground(league),
    baseColor: isValidHex(league?.primary_color) ? league.primary_color : '#2563EB',
    backgroundImageUrl: null,
    subtitle: [CATEGORY_LABELS[category?.type] || category?.type, season?.name].filter(Boolean).join(' · '),
    scale: EXPORT_SCALE
  }
  setExportSponsorsVisible(true)
  const plan = planJornadaZip(matchday)
  const entries = []

  // La tabla se expande en una imagen por división.
  let tableJobs = []
  if (plan.some(p => p.kind === 'tabla')) {
    const until = String(matchday?.date || '')
    const upTo = allMatchdays.filter(md => !until || !md.date || String(md.date) <= until)
    const regular = upTo.map(md => ({ ...md, games: (md.games || []).filter(m => countsForStandings(m.type)) }))
    const table = calculateTable(regular.flatMap(md => md.games), teams, league?.tiebreaker_config)
      .filter(r => teams.find(t => t.id === r.id)?.active !== false)
    const divisions = await getDivisionsByCategoryId(category.id).catch(() => [])
    const active = (divisions || []).filter(d => d.active !== false)
    tableJobs = active.length > 1
      ? active.map((d, i) => ({ rows: table.filter(r => r.division_id === d.id), name: `${String(5 + i).padStart(2, '0')}-tabla-${slugifyFileName(d.name)}.png`, title: d.name }))
          .filter(j => j.rows.length)
      : [{ rows: table, name: '05-tabla.png' }]
    tableJobs = tableJobs.map(j => ({ ...j, matchdays: regular }))
  }

  const jobs = plan.flatMap(p => (p.kind === 'tabla' ? tableJobs.map(j => ({ ...j, kind: 'tabla' })) : [p]))
  let done = 0
  onProgress(0, jobs.length)

  for (const job of jobs) {
    let canvas
    if (job.kind === 'jornada') {
      canvas = await renderJornadaCanvas({ league, matchday, mvpByMatch, showMvp: true, ...common, format: job.format })
    } else if (job.kind === 'previa') {
      canvas = await renderPreviewCanvas({ league, matchday, standingsById, byeTeams, featuredMatchId: 'auto', ...common, format: job.format })
    } else if (job.kind === 'tabla') {
      canvas = await renderStandingsCanvas({
        league, rows: job.rows, statKey: 'record', tableStyle: 'compact', showMedals: true, matchdays: job.matchdays,
        ...common,
        subtitle: [job.title, common.subtitle].filter(Boolean).join(' · '),
        format: getRecommendedFormat(job.rows.length)
      })
    } else {
      const m = job.match
      const stats = statsByMatch[m.id] || []
      const stage = m.type && m.type !== 'Regular' ? STAGE_LABELS[m.type] : null
      canvas = await renderMatchCanvas({
        league, match: m,
        title: stage || (isPlayed(m) ? 'Resultado final' : 'Próximo partido'),
        stats, statSections,
        mvpName: mvpByMatch[m.id]?.name || calculateMatchMVP(stats, statSections.map(s => s.key))?.name || null,
        showPerformers: true,
        ...common,
        format: 'square'
      })
    }
    entries.push({ name: job.name, data: await canvasToBytes(canvas) })
    done += 1
    onProgress(done, jobs.length)
  }

  return new Blob([buildZip(entries)], { type: 'application/zip' })
}
