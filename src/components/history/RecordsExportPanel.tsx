import { useState } from 'react'

import ExportShell, { ExportOption } from '../common/ExportShell'
import { Segmented } from '../ui'
import { renderRecordsCanvas } from '../../utils/renderRecordsCanvas'
import { hallOfFame, STAT_FIELDS } from '../../utils/history'
import type { HistoryRecord, SeasonResult, StatField } from '../../utils/history'

const MODE_OPTIONS = [
  { value: 'records' as const, label: 'Récords' },
  { value: 'fame' as const, label: 'Salón de la fama' }
]
const TOP_OPTIONS = [
  { value: '5', label: 'Top 5' },
  { value: '10', label: 'Top 10' }
]

// Mejoras · D1 — Imagen de récords / salón de la fama (Historia).
function RecordsExportPanel({ onClose, league, results, records, statLabels, initialMode = 'records', initialStat = 'touchdown', statKeys, subtitle }: {
  onClose: () => void
  league: { id?: number; name?: string; slug?: string; primary_color?: string | null }
  results: SeasonResult[]
  records: HistoryRecord[]
  statLabels: Record<string, string>
  initialMode?: 'records' | 'fame'
  initialStat?: StatField
  /** Mejoras · C1 — estadísticas que usa la liga. */
  statKeys?: readonly StatField[]
  subtitle: string
}) {
  const [mode, setMode] = useState<'records' | 'fame'>(initialMode)
  const [stat, setStat] = useState<StatField>(initialStat)
  const [top, setTop] = useState('5')
  const leaders = hallOfFame(results, stat, Number(top))

  return (
    <ExportShell
      heading={mode === 'fame' ? `Salón de la fama · ${statLabels[stat]}` : 'Récords'}
      fileName={`${mode === 'fame' ? 'salon-de-la-fama' : 'records'}-${league?.slug || 'liga'}`}
      shareText={`${mode === 'fame' ? 'Salón de la fama' : 'Récords'} — ${league?.name || ''}`}
      league={league}
      recommended={{ format: mode === 'fame' && top === '10' ? 'story' : 'square', subtitle }}
      previewKey={`${mode}|${stat}|${top}|${results.length}`}
      onReset={() => { setMode(initialMode); setStat(initialStat); setTop('5') }}
      onClose={onClose}
      render={(common, scale) => renderRecordsCanvas({ league, mode, records, leaders, stat, statLabel: statLabels[stat], ...common, scale })}
    >
      <ExportOption label="Contenido">
        <Segmented label="Contenido" block options={MODE_OPTIONS} value={mode} onChange={setMode} />
      </ExportOption>
      {mode === 'fame' && (
        <>
          <ExportOption label="Estadística">
            <select className="xp-select" value={stat} onChange={e => setStat(e.target.value as StatField)}>
              {(statKeys || STAT_FIELDS.slice(0, 4)).map(f => <option key={f} value={f}>{statLabels[f]}</option>)}
            </select>
          </ExportOption>
          <ExportOption label="Cuántos">
            <Segmented<string> label="Cuántos" block options={TOP_OPTIONS} value={top} onChange={setTop} />
          </ExportOption>
        </>
      )}
    </ExportShell>
  )
}

export default RecordsExportPanel
