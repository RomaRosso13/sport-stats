import { useState } from 'react'

import ExportShell, { ExportOption } from '../common/ExportShell'
import { Toggle } from '../ui'
import { renderJornadaCanvas } from '../../utils/renderJornadaCanvas'
import { getRecommendedFormat } from '../../utils/exportCardConfig'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }

function defaultSubtitle(category, season) {
  const categoryLabel = CATEGORY_LABELS[category?.type] || category?.type || ''
  return [categoryLabel, season?.name].filter(Boolean).join(' · ')
}

// Rediseño 2027 · Fase 5.5 (E2) — Opciones propias de la imagen de jornada:
// partido destacado y mostrar el MVP de cada partido.
function JornadaExportPanel({ onClose, league, category, season, matchday, mvpByMatch = {} }) {
  const games = matchday?.games || []
  const hasMvp = games.some(g => mvpByMatch[g.id]?.name)
  const [featuredMatchId, setFeaturedMatchId] = useState<string | null>(null)
  const [showMvp, setShowMvp] = useState(true)

  return (
    <ExportShell
      heading={matchday?.name || 'Jornada'}
      fileName={`jornada-${matchday?.name || 'liga'}-${league?.slug || 'liga'}`.replace(/\s+/g, '-').toLowerCase()}
      shareTitle={matchday?.name}
      shareText={`${matchday?.name} — ${league?.name || ''}`}
      league={league}
      recommended={{ format: getRecommendedFormat(games.length), subtitle: defaultSubtitle(category, season) }}
      previewKey={`${featuredMatchId}|${showMvp}`}
      onReset={() => { setFeaturedMatchId(null); setShowMvp(true) }}
      onClose={onClose}
      render={(common, scale) => renderJornadaCanvas({ league, matchday, featuredMatchId, mvpByMatch, showMvp, ...common, scale })}
    >
      <ExportOption label="Partido destacado" hint="Sale arriba en grande, con los colores de los dos equipos.">
        <select className="xp-select" value={featuredMatchId ?? ''} onChange={e => setFeaturedMatchId(e.target.value || null)}>
          <option value="">Ninguno</option>
          {games.map(game => (
            <option key={game.id} value={game.id}>{game.local_team?.name} vs {game.visit_team?.name}</option>
          ))}
        </select>
      </ExportOption>

      {hasMvp && <Toggle label="Mostrar MVP de cada partido" checked={showMvp} onChange={setShowMvp} />}
    </ExportShell>
  )
}

export default JornadaExportPanel
