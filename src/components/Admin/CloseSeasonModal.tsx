import { useEffect, useState } from 'react'

import { getCategoriesBySeasonId } from '../../services/category.service.js'
import { getTeamsByCategoryId } from '../../services/team.service.js'
import { getMatchDaysByCategoryId } from '../../services/matchday.service.js'
import { getMatchesByMatchDayIds } from '../../services/match.service.js'
import { getIndividualStatsByCategory } from '../../services/individual_stats.service.js'
import { getDivisionsByCategoryId } from '../../services/division.service.js'
import { closeSeason, copySeason, getCareerKeysByTeamIds } from '../../services/history.service.js'
import { buildCategoryResult, nextSeasonName, toPayload, withChampion } from '../../utils/seasonClose'
import type { CategoryResult } from '../../utils/seasonClose'

import './CloseSeasonModal.css'
import { Button, Modal } from '../ui'

// Mejoras · A8 — Cerrar temporada: el campeón de cada categoría se propone
// solo (ganador de la Final; sin playoffs, el 1º de la tabla) y el admin lo
// puede corregir. Se guarda la foto fija que alimenta la Historia y la
// temporada queda archivada. Opcional: crear la siguiente con los mismos
// equipos y rosters.

type Season = { id: number; name: string; circuit?: string | null; previous_season_id?: number | null }

const SOURCE_LABEL = {
  final: 'Ganador de la Final',
  tabla: 'Sin Final: 1º de la tabla',
  manual: 'Elegido a mano'
}

function CloseSeasonModal({ season, seasons, tiebreakerConfig, onClose, onDone }: {
  season: Season
  seasons: Season[]
  tiebreakerConfig?: unknown
  onClose: () => void
  onDone: (created: unknown | null) => void
}) {
  const [results, setResults] = useState<CategoryResult[] | null>(null)
  const [empty, setEmpty] = useState<string[]>([])
  const [loadError, setLoadError] = useState('')
  const alreadyContinued = seasons.some(s => s.previous_season_id === season.id)
  const [createNext, setCreateNext] = useState(!alreadyContinued)
  const [nextName, setNextName] = useState(() => nextSeasonName(season.name))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    async function load() {
      try {
        const cats = await getCategoriesBySeasonId(season.id)
        const built = await Promise.all(cats.map(async cat => {
          const [teams, mds, stats, divisions] = await Promise.all([
            getTeamsByCategoryId(cat.id),
            getMatchDaysByCategoryId(cat.id),
            getIndividualStatsByCategory(cat.id),
            getDivisionsByCategoryId(cat.id).catch(() => [])
          ])
          const matches = mds.length ? await getMatchesByMatchDayIds(mds.map(md => md.id)) : []
          const careerKeys = await getCareerKeysByTeamIds(teams.map(t => t.id))
          const statRows = stats.map(r => ({ ...r, player: r.player ? { ...r.player, career_key: careerKeys[r.player.id] ?? null } : null }))
          return buildCategoryResult({ category: cat, teams, matches, statRows, divisions, tiebreakerConfig })
        }))
        if (!alive) return
        setResults(built.filter(r => r.match_count > 0))
        setEmpty(built.filter(r => r.match_count === 0).map(r => r.category_name))
      } catch (err) {
        console.error(err)
        if (alive) setLoadError('No se pudieron cargar los resultados de la temporada')
      }
    }
    load()
    return () => { alive = false }
  }, [season.id, tiebreakerConfig])

  function change(index: number, field: 'champion' | 'runner', value: string) {
    setResults(prev => prev && prev.map((r, i) => {
      if (i !== index) return r
      const champ = field === 'champion' ? value : r.champion?.team_id ?? null
      let runner = field === 'runner' ? value : r.runner_up?.team_id ?? null
      if (runner != null && String(runner) === String(champ)) runner = null
      return withChampion(r, champ, runner)
    }))
  }

  async function confirm() {
    if (!results) return
    try {
      setSaving(true)
      setError('')
      await closeSeason(season.id, results.map(toPayload))
      let created = null
      if (createNext && nextName.trim()) created = await copySeason(season.id, nextName.trim(), season.circuit || '', true)
      onDone(created)
      onClose()
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo cerrar la temporada')
    } finally {
      setSaving(false)
    }
  }

  const missing = (results || []).some(r => !r.champion)

  return (
    <Modal
      onClose={onClose}
      title={`Cerrar ${season.name}`}
      eyebrow={'Gestor de temporada'}
      size="lg"
      className="csm-wide"
      error={loadError || error}
      busy={saving}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={confirm} disabled={saving || !results || (createNext && !nextName.trim())}>
            {saving ? 'Cerrando…' : missing ? 'Cerrar sin campeón en alguna' : 'Cerrar temporada'}
          </Button>
        </>
      }
    >
      <p className="close-intro">
        Se guarda cómo terminó cada categoría y pasa a la Historia. Revisa al campeón antes de confirmar.
      </p>

      {!results && !loadError && <div className="close-skeleton" aria-label="Calculando resultados"><span /><span /></div>}

      {results && (
        <div className="close-cats">
          {results.length === 0 && <p className="close-empty">Ninguna categoría tiene partidos terminados todavía.</p>}
          {results.map((r, i) => {
            const options = r.standings.filter(s => s.team_id != null)
            return (
              <div key={String(r.category_id)} className="close-cat">
                <b className="close-cat-name">{r.category_name}</b>
                <label>
                  Campeón
                  <select value={r.champion?.team_id != null ? String(r.champion.team_id) : ''} onChange={e => change(i, 'champion', e.target.value)}>
                    <option value="">Sin campeón</option>
                    {options.map(s => <option key={String(s.team_id)} value={String(s.team_id)}>{s.name}</option>)}
                  </select>
                </label>
                <label>
                  Subcampeón
                  <select value={r.runner_up?.team_id != null ? String(r.runner_up.team_id) : ''} onChange={e => change(i, 'runner', e.target.value)}>
                    <option value="">Sin subcampeón</option>
                    {options.filter(s => String(s.team_id) !== String(r.champion?.team_id)).map(s => <option key={String(s.team_id)} value={String(s.team_id)}>{s.name}</option>)}
                  </select>
                </label>
                <span className={`close-src is-${r.needs_review && r.champion_source !== 'manual' ? 'review' : r.champion_source}`}>
                  {r.needs_review && r.champion_source !== 'manual' ? 'Hubo varias finales: confírmalo' : SOURCE_LABEL[r.champion_source]}
                </span>
              </div>
            )
          })}
          {empty.length > 0 && <p className="close-note">Sin partidos terminados (no se guardan): {empty.join(', ')}.</p>}
        </div>
      )}

      <ul className="close-facts">
        <li><b>Se guarda</b> la tabla final, los líderes, los récords y el campeón de cada categoría.</li>
        <li><b>Queda archivada:</b> sale del sitio y solo se ve en la Historia.</li>
        <li><b>Se puede reabrir</b> si hubo un error, y volver a cerrar.</li>
      </ul>

      <label className="csm-check">
        <input type="checkbox" checked={createNext} onChange={e => setCreateNext(e.target.checked)} />
        <span>Crear la siguiente temporada con los mismos equipos y rosters{alreadyContinued ? ' (ya existe una que continúa a esta)' : ''}</span>
      </label>
      {createNext && (
        <label>
          Nombre de la siguiente
          <input value={nextName} onChange={e => setNextName(e.target.value)} />
        </label>
      )}
    </Modal>
  )
}

export default CloseSeasonModal
