import ExportShell from '../common/ExportShell'
import { renderBracketCanvas } from '../../utils/renderBracketCanvas'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }

// Mejoras · D1 — Imagen del cuadro de playoffs.
function BracketExportPanel({ onClose, league, category, season, matchesByStage, champion, bracketLabel }) {
  const subtitle = [CATEGORY_LABELS[category?.type] || category?.type, season?.name].filter(Boolean).join(' · ')
  const key = Object.values(matchesByStage || {}).flat().map((m: { id: number; status: string; local_points?: number; visit_points?: number }) => `${m.id}:${m.status}:${m.local_points}-${m.visit_points}`).join(',')

  return (
    <ExportShell
      heading={bracketLabel ? `Cuadro · ${bracketLabel}` : 'Cuadro de playoffs'}
      fileName={`playoffs-${bracketLabel || category?.type || 'liga'}-${league?.slug || 'liga'}`.replace(/\s+/g, '-').toLowerCase()}
      shareText={`Playoffs — ${league?.name || ''}`}
      league={league}
      recommended={{ format: 'story', subtitle }}
      previewKey={`${key}|${champion?.id}`}
      onClose={onClose}
      render={(common, scale) => renderBracketCanvas({ league, matchesByStage, champion, bracketLabel, ...common, scale })}
    />
  )
}

export default BracketExportPanel
