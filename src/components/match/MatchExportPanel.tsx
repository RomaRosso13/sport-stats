import { useState } from 'react'

import ExportShell from '../common/ExportShell'
import { Toggle } from '../ui'
import { renderMatchCanvas } from '../../utils/renderMatchCanvas'
import { STAGE_LABELS } from '../../utils/matchStages'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }

// Rediseño 2027 · Fase 5.5 (E5) — Imagen de un partido (MatchDetail).
function MatchExportPanel({ onClose, league, category, season, match, stats, statSections, mvpName }) {
  const [showPerformers, setShowPerformers] = useState(true)
  const finished = match?.status === 'Terminado'
  const stage = match?.type && match.type !== 'Regular' ? STAGE_LABELS[match.type] : null
  const title = stage || (finished ? 'Resultado final' : 'Próximo partido')
  const subtitle = [CATEGORY_LABELS[category?.type] || category?.type, season?.name].filter(Boolean).join(' · ')
  const vs = `${match?.local_team?.name} vs ${match?.visit_team?.name}`

  return (
    <ExportShell
      heading={vs}
      fileName={`partido-${vs}`.replace(/\s+/g, '-').toLowerCase()}
      shareText={finished ? `${match.local_team.name} ${match.local_points}–${match.visit_points} ${match.visit_team.name}` : vs}
      league={league}
      recommended={{ format: 'square', subtitle }}
      previewKey={`${showPerformers}|${stats.length}|${mvpName}`}
      onReset={() => setShowPerformers(true)}
      onClose={onClose}
      render={(common, scale) => renderMatchCanvas({ league, match, title, stats, statSections, mvpName, showPerformers, ...common, scale })}
    >
      {stats.length > 0 && <Toggle label="Mostrar destacados de cada equipo" checked={showPerformers} onChange={setShowPerformers} />}
    </ExportShell>
  )
}

export default MatchExportPanel
