import ExportShell from '../common/ExportShell'
import { renderPlayerCanvas } from '../../utils/renderPlayerCanvas'

// Rediseño 2027 · Fase 5.5 (E5) — Imagen de un jugador (PlayerProfile).
function PlayerExportPanel({ onClose, league, season, player, stats, ranks, statSections, attendanceRate }) {
  return (
    <ExportShell
      heading={player?.name || 'Jugador'}
      fileName={`jugador-${player?.name || 'liga'}`.replace(/\s+/g, '-').toLowerCase()}
      shareText={`${player?.name} — ${player?.team?.name || ''}`}
      league={league}
      recommended={{ format: 'square', subtitle: [player?.team?.category?.type, season?.name].filter(Boolean).join(' · ') }}
      previewKey={`${player?.id}|${JSON.stringify(stats)}`}
      onClose={onClose}
      render={(common, scale) => renderPlayerCanvas({ league, player, stats, ranks, statSections, attendanceRate, ...common, scale })}
    />
  )
}

export default PlayerExportPanel
