import { useState } from 'react'

import ExportShell, { ExportOption } from '../common/ExportShell'
import { Segmented, Toggle } from '../ui'
import { renderStandingsCanvas } from '../../utils/renderStandingsCanvas'
import { TOP_N_OPTIONS, getRecommendedFormat, getVisibleRows } from '../../utils/exportCardConfig'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }
const STYLE_OPTIONS = [
  { value: 'compact', label: 'Compacta' },
  { value: 'full', label: 'Completa' }
]
const STAT_OPTIONS = [
  { value: 'record', label: 'Récord' },
  { value: 'diff', label: 'Dif.' },
  { value: 'form', label: 'Racha' }
]
const TOP_OPTIONS = TOP_N_OPTIONS.map(o => ({ value: String(o.value ?? 'all'), label: o.label }))

function defaultSubtitle(category, season) {
  const categoryLabel = CATEGORY_LABELS[category?.type] || category?.type || ''
  return [categoryLabel, season?.name].filter(Boolean).join(' · ')
}

// Rediseño 2027 · Fase 5.5 (E3) — Opciones propias de la imagen de tabla.
function StandingsExportPanel({ onClose, league, category, season, calculatedTable, matchdays }) {
  const teamCount = calculatedTable.length
  const initialTop = teamCount > 10 ? '10' : 'all'
  const [tableStyle, setTableStyle] = useState('compact')
  const [statKey, setStatKey] = useState('record')
  const [top, setTop] = useState(initialTop)
  const [showMedals, setShowMedals] = useState(true)

  const rows = getVisibleRows(calculatedTable, top === 'all' ? null : Number(top))

  return (
    <ExportShell
      heading="Tabla de posiciones"
      fileName={`tabla-posiciones-${league?.slug || 'liga'}`}
      shareText={`Tabla de posiciones — ${league?.name || ''}`}
      league={league}
      recommended={{ format: getRecommendedFormat(Math.min(teamCount, 10)), subtitle: defaultSubtitle(category, season) }}
      previewKey={`${tableStyle}|${statKey}|${top}|${showMedals}|${rows.map(r => `${r.id}:${r.puntos}`).join(',')}`}
      onReset={() => { setTableStyle('compact'); setStatKey('record'); setTop(initialTop); setShowMedals(true) }}
      onClose={onClose}
      render={(common, scale) => renderStandingsCanvas({ league, rows, statKey, tableStyle, showMedals, matchdays, ...common, scale })}
    >
      <ExportOption label="Estilo de tabla">
        <Segmented<string> label="Estilo de tabla" block options={STYLE_OPTIONS} value={tableStyle} onChange={setTableStyle} />
      </ExportOption>

      {tableStyle === 'compact' && (
        <ExportOption label="Dato por equipo">
          <Segmented<string> label="Dato por equipo" block options={STAT_OPTIONS} value={statKey} onChange={setStatKey} />
        </ExportOption>
      )}

      <ExportOption label="Cuántos equipos">
        <Segmented<string> label="Cuántos equipos" block options={TOP_OPTIONS} value={top} onChange={setTop} />
      </ExportOption>

      <Toggle label="Resaltar al líder y el podio" checked={showMedals} onChange={setShowMedals} />
    </ExportShell>
  )
}

export default StandingsExportPanel
