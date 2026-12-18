import { useEffect, useId, useMemo, useState } from 'react'

import { getSeasonRoster, linkSeasonHistory } from '../../services/history.service.js'
import { normalizeText } from '../../utils/searchIndex'

import './CloseSeasonModal.css'

// Mejoras · A8 — Ligar historial: para temporadas que se crearon antes de
// existir "copiar equipos", une cada equipo (y sus jugadores) con su versión
// de la temporada anterior. Se sugiere por nombre; el admin corrige.

type Season = { id: number; name: string; circuit?: string | null; previous_season_id?: number | null }
type Player = { id: number; name: string; career_key?: string }
type Team = { id: number; name: string; category_id: number; lineage_key?: string; Player?: Player[] }
type Roster = { categories: { id: number; type: string }[]; teams: Team[] }

function suggestPrevious(season: Season, seasons: Season[]) {
  if (season.previous_season_id) return String(season.previous_season_id)
  const older = seasons.filter(s => s.id !== season.id && s.id < season.id).sort((a, b) => b.id - a.id)
  const sameCircuit = older.find(s => (s.circuit || '') === (season.circuit || '') && season.circuit)
  return String((sameCircuit || older[0] || seasons.find(s => s.id !== season.id))?.id ?? '')
}

function LinkSeasonModal({ season, seasons, onClose, onDone }: {
  season: Season
  seasons: Season[]
  onClose: () => void
  onDone: (summary: { teams: number; players: number }) => void
}) {
  const titleId = useId()
  const [prevId, setPrevId] = useState(() => suggestPrevious(season, seasons))
  const [rosters, setRosters] = useState<{ key: string; current: Roster; previous: Roster } | null>(null)
  const [choice, setChoice] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!prevId) return
    let alive = true
    Promise.all([getSeasonRoster(season.id), getSeasonRoster(prevId)])
      .then(([current, previous]) => { if (alive) setRosters({ key: prevId, current, previous }) })
      .catch(err => { console.error(err); if (alive) setError('No se pudieron cargar los equipos') })
    return () => { alive = false }
  }, [season.id, prevId])

  const ready = rosters && rosters.key === prevId

  // Sugerencia: misma categoría (por nombre) y mismo nombre de equipo.
  const groups = useMemo(() => {
    if (!ready) return []
    const prevCatByKey = new Map(rosters.previous.categories.map(c => [normalizeText(c.type), c]))
    return rosters.current.categories.map(cat => {
      const prevCat = prevCatByKey.get(normalizeText(cat.type))
      const prevTeams = prevCat ? rosters.previous.teams.filter(t => t.category_id === prevCat.id) : []
      const teams = rosters.current.teams.filter(t => t.category_id === cat.id).sort((a, b) => a.name.localeCompare(b.name))
      const suggested = Object.fromEntries(teams.map(t => {
        const same = prevTeams.find(p => (t.lineage_key && p.lineage_key === t.lineage_key) || normalizeText(p.name) === normalizeText(t.name))
        return [t.id, same ? String(same.id) : '']
      }))
      return { cat, prevCat, prevTeams, teams, suggested }
    })
  }, [ready, rosters])

  const pickFor = (teamId: number, suggested: Record<number, string>) => (teamId in choice ? choice[teamId] : suggested[teamId] ?? '')

  const pairs = useMemo(() => {
    const teams: [number, number][] = []
    const players: [number, number][] = []
    groups.forEach(g => g.teams.forEach(t => {
      const prev = g.prevTeams.find(p => String(p.id) === pickFor(t.id, g.suggested))
      if (!prev) return
      teams.push([t.id, prev.id])
      const prevByName = new Map((prev.Player || []).map(p => [normalizeText(p.name), p]))
      ;(t.Player || []).forEach(p => {
        const old = prevByName.get(normalizeText(p.name))
        if (old) players.push([p.id, old.id])
      })
    }))
    return { teams, players }
  }, [groups, choice]) // eslint-disable-line react-hooks/exhaustive-deps

  async function apply() {
    try {
      setSaving(true)
      setError('')
      const summary = await linkSeasonHistory(season.id, prevId, pairs)
      onDone(summary || { teams: pairs.teams.length, players: pairs.players.length })
      onClose()
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo ligar el historial')
    } finally {
      setSaving(false)
    }
  }

  const others = seasons.filter(s => s.id !== season.id)

  return (
    <div className="modal-backdrop">
      <div className="modal csm-wide" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h3 id={titleId}>Ligar historial de {season.name}</h3>
        <p className="close-intro">
          Une cada equipo con su versión de otra temporada para que su historial (títulos, récords, carreras de jugadores) continúe. Los jugadores se unen por nombre.
        </p>

        <label>
          Temporada anterior
          <select value={prevId} onChange={e => { setPrevId(e.target.value); setChoice({}) }}>
            {others.map(s => <option key={s.id} value={s.id}>{s.name}{s.circuit ? ` · ${s.circuit}` : ''}</option>)}
          </select>
        </label>

        {!ready && !error && <div className="close-skeleton" aria-label="Cargando equipos"><span /><span /></div>}

        {ready && groups.map(g => (
          <section key={g.cat.id} className="link-cat" aria-label={g.cat.type}>
            <h4>{g.cat.type}{!g.prevCat && ' · sin categoría equivalente en la anterior'}</h4>
            {g.teams.map(t => {
              const value = pickFor(t.id, g.suggested)
              const prev = g.prevTeams.find(p => String(p.id) === value)
              const matched = prev ? (t.Player || []).filter(p => (prev.Player || []).some(o => normalizeText(o.name) === normalizeText(p.name))).length : 0
              return (
                <div key={t.id} className="link-row">
                  <b>{t.name}</b>
                  <span className="link-arrow" aria-hidden="true">←</span>
                  <select aria-label={`Equipo anterior de ${t.name}`} value={value} onChange={e => setChoice(prev => ({ ...prev, [t.id]: e.target.value }))} disabled={!g.prevCat}>
                    <option value="">Equipo nuevo</option>
                    {g.prevTeams.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <span className="link-count">{prev ? `${matched} jugador${matched === 1 ? '' : 'es'}` : ''}</span>
                </div>
              )
            })}
          </section>
        ))}

        {ready && (
          <p className="link-summary">
            Se ligarán <b>{pairs.teams.length}</b> equipos y <b>{pairs.players.length}</b> jugadores.
          </p>
        )}

        {error && <p className="modal-error">{error}</p>}

        <div className="modal-actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="button" className="primary" onClick={apply} disabled={saving || !ready || pairs.teams.length === 0}>
            {saving ? 'Ligando…' : 'Ligar historial'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default LinkSeasonModal
