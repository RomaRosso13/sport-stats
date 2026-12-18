import { useState } from 'react'

import ExportShell, { ExportOption } from '../common/ExportShell'
import { Segmented, Toggle } from '../ui'
import { renderJornadaCanvas } from '../../utils/renderJornadaCanvas'
import { renderPreviewCanvas } from '../../utils/renderPreviewCanvas'
import { getRecommendedFormat } from '../../utils/exportCardConfig'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }

function defaultSubtitle(category, season) {
  const categoryLabel = CATEGORY_LABELS[category?.type] || category?.type || ''
  return [categoryLabel, season?.name].filter(Boolean).join(' · ')
}

const KIND_OPTIONS = [
  { value: 'previa' as const, label: 'Previa' },
  { value: 'resultados' as const, label: 'Resultados' }
]

// Rediseño 2027 · Fase 5.5 (E2) — Imagen de la jornada: partido destacado y
// MVP de cada partido. Mejoras · D1: también la previa (hora, cancha, lugar
// y récord de cada equipo, y el partido de la jornada).
function JornadaExportPanel({ onClose, league, category, season, matchday, mvpByMatch = {}, standingsById = {}, byeTeams = [] }) {
  const games = matchday?.games || []
  const pending = games.filter(g => g.status !== 'Terminado' && g.status !== 'Por aprobar')
  const anyFinished = games.some(g => g.status === 'Terminado')
  const canPreview = pending.length > 0
  const hasMvp = games.some(g => mvpByMatch[g.id]?.name)
  const defaultKind = canPreview && !anyFinished ? 'previa' : 'resultados'
  const [kind, setKind] = useState<'previa' | 'resultados'>(defaultKind)
  const [featuredMatchId, setFeaturedMatchId] = useState<string | null>(null)
  const [previewFeatured, setPreviewFeatured] = useState<string>('auto')
  const [showMvp, setShowMvp] = useState(true)
  const isPreview = kind === 'previa' && canPreview
  const rowCount = isPreview ? pending.length : games.length

  return (
    <ExportShell
      heading={isPreview ? `Previa · ${matchday?.name || 'Jornada'}` : (matchday?.name || 'Jornada')}
      fileName={`${isPreview ? 'previa' : 'jornada'}-${matchday?.name || 'liga'}-${league?.slug || 'liga'}`.replace(/\s+/g, '-').toLowerCase()}
      shareTitle={matchday?.name}
      shareText={`${isPreview ? 'Previa · ' : ''}${matchday?.name} — ${league?.name || ''}`}
      league={league}
      recommended={{ format: getRecommendedFormat(rowCount), subtitle: defaultSubtitle(category, season) }}
      previewKey={`${kind}|${featuredMatchId}|${previewFeatured}|${showMvp}`}
      onReset={() => { setKind(defaultKind); setFeaturedMatchId(null); setPreviewFeatured('auto'); setShowMvp(true) }}
      onClose={onClose}
      render={(common, scale) => isPreview
        ? renderPreviewCanvas({ league, matchday, standingsById, byeTeams, featuredMatchId: previewFeatured, ...common, scale })
        : renderJornadaCanvas({ league, matchday, featuredMatchId, mvpByMatch, showMvp, ...common, scale })}
      renderAnimated={(common, scale) => isPreview
        ? renderPreviewCanvas({ league, matchday, standingsById, byeTeams, featuredMatchId: previewFeatured, ...common, scale, animate: true })
        : renderJornadaCanvas({ league, matchday, featuredMatchId, mvpByMatch, showMvp, ...common, scale, animate: true })}
    >
      {canPreview && anyFinished && (
        <ExportOption label="Imagen">
          <Segmented label="Imagen" block options={KIND_OPTIONS} value={kind} onChange={setKind} />
        </ExportOption>
      )}

      {isPreview ? (
        <ExportOption label="Partido de la jornada" hint="Automático: el de los dos equipos mejor colocados.">
          <select className="xp-select" value={previewFeatured} onChange={e => setPreviewFeatured(e.target.value)}>
            <option value="auto">Automático</option>
            <option value="">Ninguno</option>
            {pending.map(game => (
              <option key={game.id} value={game.id}>{game.local_team?.name} vs {game.visit_team?.name}</option>
            ))}
          </select>
        </ExportOption>
      ) : (
        <>
          <ExportOption label="Partido destacado" hint="Sale arriba en grande, con los colores de los dos equipos.">
            <select className="xp-select" value={featuredMatchId ?? ''} onChange={e => setFeaturedMatchId(e.target.value || null)}>
              <option value="">Ninguno</option>
              {games.map(game => (
                <option key={game.id} value={game.id}>{game.local_team?.name} vs {game.visit_team?.name}</option>
              ))}
            </select>
          </ExportOption>

          {hasMvp && <Toggle label="Mostrar MVP de cada partido" checked={showMvp} onChange={setShowMvp} />}
        </>
      )}
    </ExportShell>
  )
}

export default JornadaExportPanel
