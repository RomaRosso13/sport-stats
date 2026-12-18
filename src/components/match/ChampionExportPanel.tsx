import ExportShell from '../common/ExportShell'
import { renderChampionCanvas } from '../../utils/renderChampionCanvas'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }

// Rediseño 2027 · Fase 5.5 (E5) — Imagen del campeón (Playoffs).
function ChampionExportPanel({ onClose, league, category, season, champion, finalMatch, bracketLabel }) {
  const subtitle = [CATEGORY_LABELS[category?.type] || category?.type, season?.name].filter(Boolean).join(' · ')

  return (
    <ExportShell
      heading={`Campeón · ${champion?.name}`}
      fileName={`campeon-${champion?.name || 'liga'}`.replace(/\s+/g, '-').toLowerCase()}
      shareText={`¡${champion?.name} es campeón! — ${league?.name || ''}`}
      league={league}
      recommended={{ format: 'square', subtitle }}
      previewKey={`${champion?.id}|${finalMatch?.id}`}
      onClose={onClose}
      render={(common, scale) => renderChampionCanvas({ league, champion, finalMatch, bracketLabel, seasonName: season?.name, ...common, scale })}
    />
  )
}

export default ChampionExportPanel
