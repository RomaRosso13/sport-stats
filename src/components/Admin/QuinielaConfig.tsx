import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'

import { Button, PillGroup, SectionHeader, Toggle } from '../ui'
import { getLeaderboard, getQuinielaPlayers, setQuinielaPlayerHidden, updateLeagueQuinielaConfig } from '../../services/quiniela.service'
import { useToast } from '../../context/ToastContext'

import './QuinielaConfig.css'

// Mejoras · A10 — Configuración → Quiniela (maqueta "Admin · Configuración y
// apodos"): activar, playoffs, cuándo se cierra el voto y ocultar apodos.

type League = {
  id: number | string
  slug?: string
  quiniela_enabled?: boolean | null
  quiniela_playoffs?: boolean | null
  quiniela_lock?: string | null
}
type Player = { player_id: string; nickname: string; hidden: boolean; points: number; picks: number }
type Lock = 'match' | 'matchday'

const PAGE = 8

function QuinielaConfig({ league, seasonId, onSaved }: { league: League; seasonId?: number | string | null; onSaved?: () => void }) {
  const toast = useToast()
  const [enabled, setEnabled] = useState(!!league.quiniela_enabled)
  const [playoffs, setPlayoffs] = useState(league.quiniela_playoffs !== false)
  const [lock, setLock] = useState<Lock>(league.quiniela_lock === 'matchday' ? 'matchday' : 'match')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const [players, setPlayers] = useState<Player[] | null>(null)
  const [voters, setVoters] = useState<number | null>(null)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    if (!seasonId) return
    let alive = true
    getQuinielaPlayers(seasonId)
      .then(rows => { if (alive) setPlayers(rows) })
      .catch(err => { if (alive) { setPlayers([]); setLoadError(err.message) } })
    return () => { alive = false }
  }, [seasonId])

  // "N votaron en la temporada" (los que tienen al menos un voto).
  useEffect(() => {
    if (!seasonId) return
    let alive = true
    getLeaderboard(seasonId, null).then(rows => { if (alive) setVoters(rows.length) }).catch(() => {})
    return () => { alive = false }
  }, [seasonId])

  async function save() {
    try {
      setSaving(true)
      setError('')
      await updateLeagueQuinielaConfig(league.id, { enabled, playoffs, lock })
      setSaved(true)
      onSaved?.()
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar. ¿Ya corriste el script 2026-12-18_quiniela.sql en Supabase?')
    } finally {
      setSaving(false)
    }
  }

  async function toggleHidden(p: Player) {
    try {
      setBusyId(p.player_id)
      await setQuinielaPlayerHidden(p.player_id, !p.hidden)
      setPlayers(prev => (prev || []).map(x => (x.player_id === p.player_id ? { ...x, hidden: !p.hidden } : x)))
      toast.success(p.hidden ? `${p.nickname} vuelve a la tabla` : `${p.nickname} quedó oculto`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const dirty = enabled !== !!league.quiniela_enabled || playoffs !== (league.quiniela_playoffs !== false) || lock !== (league.quiniela_lock === 'matchday' ? 'matchday' : 'match')
  const q = query.trim().toLowerCase()
  const filtered = (players || []).filter(p => !q || p.nickname.toLowerCase().includes(q))
  const visible = showAll || q ? filtered : filtered.slice(0, PAGE)

  return (
    <div className="adm-split qnc">
      <section className="adm-main">
        <SectionHeader title="Cómo funciona" />
        <p className="cfg-help">Los aficionados entran con un apodo, sin cuenta. Su voto se guarda en su celular.</p>
        <div className="qnc-opts">
          <Toggle checked={enabled} onChange={v => { setEnabled(v); setSaved(false) }} label={<span><b>Quiniela activa</b><small>Aparece en el menú y en el Inicio</small></span>} />
          <Toggle checked={playoffs} onChange={v => { setPlayoffs(v); setSaved(false) }} label={<span><b>Incluir playoffs</b><small>Los partidos de playoffs también se votan</small></span>} />
          <div className="qnc-lock">
            <b>Se cierra el voto</b>
            <PillGroup<Lock>
              label="Se cierra el voto"
              options={[{ value: 'match', label: 'A la hora de cada partido' }, { value: 'matchday', label: 'Al empezar la jornada' }]}
              value={lock}
              onChange={v => { setLock(v); setSaved(false) }}
            />
          </div>
          <div className="qnc-rules">
            <b>Puntos</b>
            <span>1 por ganador acertado. El marcador es opcional y solo desempata. Los pospuestos cuentan cuando se juegan; un forfeit cuenta como resultado normal; empate o "ninguno se presentó" no da punto a nadie.</span>
          </div>
        </div>
        {error && <p className="modal-error">{error}</p>}
        <div className="cfg-actions">
          {saved && <span className="cfg-saved" role="status">✓ Guardado</span>}
          {league.slug && enabled && !dirty && <a className="fs-underline" href={`/${league.slug}/quiniela`} target="_blank" rel="noreferrer">Ver la quiniela</a>}
          <Button onClick={save} disabled={saving || !dirty}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </div>
      </section>

      <section className="adm-side">
        <SectionHeader as="h3" title="Apodos" action={voters != null ? <span className="cfg-count">{voters} con votos</span> : undefined} />
        <p className="cfg-help">Oculta un apodo ofensivo: sale de la tabla y esa persona tiene que elegir otro. Las groserías comunes se bloquean solas.</p>
        {players === null ? (
          <p className="cfg-help">Cargando…</p>
        ) : loadError ? (
          <p className="modal-error">{loadError}</p>
        ) : players.length === 0 ? (
          <p className="cfg-help">Todavía nadie se ha registrado.</p>
        ) : (
          <>
            {players.length > PAGE && (
              <input className="fs-input qnc-search" type="search" placeholder="Buscar apodo" aria-label="Buscar apodo" value={query} onChange={e => setQuery(e.target.value)} />
            )}
            <ul className="qnc-list">
              {visible.map((p, i) => (
                <li key={p.player_id} className={p.hidden ? 'is-hidden' : ''} style={{ '--i': i } as CSSProperties}>
                  <span className="qnc-nick">{p.nickname}</span>
                  <b>{p.points}</b>
                  <Button size="sm" variant={p.hidden ? 'danger' : 'ghost'} disabled={busyId === p.player_id} onClick={() => toggleHidden(p)}>
                    {p.hidden ? 'Mostrar' : 'Ocultar'}
                  </Button>
                </li>
              ))}
            </ul>
            {!q && filtered.length > PAGE && (
              <button type="button" className="qnc-more" onClick={() => setShowAll(v => !v)}>
                {showAll ? 'Ver menos' : `Ver los ${filtered.length} apodos`}
              </button>
            )}
          </>
        )}
      </section>
    </div>
  )
}

export default QuinielaConfig
