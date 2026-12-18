import { useState } from 'react'

import ExportShell, { ExportOption } from '../common/ExportShell'
import { PillGroup, Segmented, Toggle } from '../ui'
import { renderPlayerStatsCanvas } from '../../utils/renderPlayerStatsCanvas'
import { PLAYER_TOP_N_OPTIONS, getRecommendedFormat, getVisibleRows } from '../../utils/exportCardConfig'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }
const MODE_OPTIONS = [
  { value: 'stat', label: 'Por estadística' },
  { value: 'complete', label: 'Más completos' }
]
const TOP_OPTIONS = PLAYER_TOP_N_OPTIONS.map(o => ({ value: String(o.value), label: o.label }))

function defaultSubtitle(category, season) {
  const categoryLabel = CATEGORY_LABELS[category?.type] || category?.type || ''
  return [categoryLabel, season?.name].filter(Boolean).join(' · ')
}

// Rediseño 2027 · Fase 5.5 (E4) — Opciones propias de la imagen de
// estadísticas: qué estadística (o los más completos), cuántos y si el
// líder sale arriba en grande.
function PlayerStatsExportPanel({ onClose, league, category, season, leaderboards, statSections, completePlayers, statKey: initialStatKey }) {
  const [mode, setMode] = useState('stat')
  const [selectedStatKey, setSelectedStatKey] = useState(initialStatKey)
  const section = statSections.find(s => s.key === selectedStatKey) || statSections[0]
  const statKey = section.key
  const statLabel = section.label
  const allRows = mode === 'complete' ? completePlayers : (leaderboards[statKey] || [])
  const initialTop = allRows.length >= 10 ? '10' : '5'
  const [top, setTop] = useState(initialTop)
  const [showMedals, setShowMedals] = useState(true)

  const rows = getVisibleRows(allRows, Number(top))

  return (
    <ExportShell
      heading={mode === 'complete' ? 'Jugadores más completos' : statLabel}
      fileName={`estadisticas-${mode === 'complete' ? 'completos' : statKey}-${league?.slug || 'liga'}`}
      shareText={`${mode === 'complete' ? 'Jugadores más completos' : statLabel} — ${league?.name || ''}`}
      league={league}
      recommended={{ format: getRecommendedFormat(Number(initialTop)), subtitle: defaultSubtitle(category, season) }}
      previewKey={`${mode}|${statKey}|${top}|${showMedals}|${rows.map(r => r.id).join(',')}`}
      onReset={() => { setTop(initialTop); setShowMedals(true) }}
      onClose={onClose}
      render={(common, scale) => renderPlayerStatsCanvas({ league, rows, mode, statKey, statLabel, showMedals, ...common, scale })}
    >
      <ExportOption label="Tipo">
        <Segmented<string> label="Tipo" block options={MODE_OPTIONS} value={mode} onChange={setMode} />
      </ExportOption>

      {mode === 'stat' && (
        <ExportOption label="Estadística">
          <PillGroup
            label="Estadística"
            options={statSections.map(s => ({ value: s.key, label: s.label }))}
            value={statKey}
            onChange={setSelectedStatKey}
          />
        </ExportOption>
      )}

      <ExportOption label="Cuántos jugadores">
        <Segmented<string> label="Cuántos jugadores" block options={TOP_OPTIONS} value={top} onChange={setTop} />
      </ExportOption>

      <Toggle label="Líder arriba con su dorsal" checked={showMedals} onChange={setShowMedals} />
    </ExportShell>
  )
}

export default PlayerStatsExportPanel
