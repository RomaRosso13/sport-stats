import { useState } from 'react'

import ExportShell, { ExportOption } from '../common/ExportShell'
import { Segmented } from '../ui'
import { renderPowerRankingCanvas } from '../../utils/renderPowerRankingCanvas'
import { getRecommendedFormat } from '../../utils/exportCardConfig'
import type { PowerRow } from '../../utils/powerRanking'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }
const TOP_OPTIONS = [
  { value: '5', label: 'Top 5' },
  { value: '10', label: 'Top 10' },
  { value: 'all', label: 'Todos' }
]

// Mejoras · C3 — Imagen del ranking de poder.
function PowerRankingExportPanel({ onClose, league, category, season, rows }: {
  onClose: () => void
  league: { id?: number; slug?: string; name?: string; primary_color?: string | null }
  category: { type?: string } | null
  season: { name?: string } | null
  rows: PowerRow[]
}) {
  const initialTop = rows.length > 10 ? '10' : 'all'
  const [top, setTop] = useState(initialTop)
  const visible = top === 'all' ? rows : rows.slice(0, Number(top))
  const subtitle = [CATEGORY_LABELS[category?.type || ''] || category?.type, season?.name].filter(Boolean).join(' · ')

  return (
    <ExportShell
      heading="Ranking de poder"
      fileName={`ranking-de-poder-${league?.slug || 'liga'}`}
      shareText={`Ranking de poder — ${league?.name || ''}`}
      league={league}
      recommended={{ format: getRecommendedFormat(visible.length), subtitle }}
      previewKey={`${top}|${visible.map(r => `${r.id}:${r.score}`).join(',')}`}
      onReset={() => setTop(initialTop)}
      onClose={onClose}
      render={(common, scale) => renderPowerRankingCanvas({ league, rows: visible, ...common, scale })}
    >
      <ExportOption label="Cuántos equipos">
        <Segmented<string> label="Cuántos equipos" block options={TOP_OPTIONS} value={top} onChange={setTop} />
      </ExportOption>
    </ExportShell>
  )
}

export default PowerRankingExportPanel
