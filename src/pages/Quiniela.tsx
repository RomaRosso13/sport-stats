import { useEffect, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import Loader from '../components/common/Loader'
import { Button, Field, Segmented } from '../components/ui'

import { useLeague } from '../context/LeagueContext'
import { useSeason } from '../context/SeasonContext'
import { useCategory } from '../context/CategoryContext'
import { useToast } from '../context/ToastContext'

import { getMatchDaysByCategoryIds } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'
import { getCrowd, getLeaderboard, getMyPicks, joinQuiniela, savePicks } from '../services/quiniela.service'

import {
  clearSession, crowdShare, isEligible, isLocked, jornadaStart, loadSession, nicknameError, pickOutcome,
  saveSession, scoreGap, summarize
} from '../utils/quiniela'
import type { QMatch, QPick, QSession, Side } from '../utils/quiniela'
import { shortPlayDate } from '../utils/reschedule'

import './Quiniela.css'

// Mejoras · A10 — Quiniela de la jornada (maqueta aprobada: Votar, Mis
// aciertos y Tabla). El aficionado entra con un apodo; su llave se guarda
// en este celular.

type Team = { id: number | string; name: string; primary_color?: string | null }
type Game = QMatch & {
  matchday_id: number | string
  local_team: Team
  visit_team: Team
  field?: { name?: string | null } | null
  categoryName?: string
}
type Jornada = { date: string; name: string; games: Game[] }
type Row = { player_id: string; nickname: string; points: number; diff: number | null; picks: number }
type Draft = { pick: Side; ls: string; vs: string }
type View = 'votar' | 'aciertos' | 'tabla'

const VIEWS = [
  { value: 'votar' as const, label: 'Votar' },
  { value: 'aciertos' as const, label: 'Mis aciertos' },
  { value: 'tabla' as const, label: 'Tabla' }
]

const hhmm = (h?: string | null) => (h || '').slice(0, 5)
const num = (s: string) => (s.trim() === '' || !/^\d{1,3}$/.test(s.trim()) ? null : Number(s))
const sessionLost = (err: unknown) => ['P0002', 'P0003'].includes(String((err as { code?: string })?.code))

function Quiniela() {
  const { league } = useLeague()
  const { season } = useSeason()
  const { categories } = useCategory()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const view: View = (['aciertos', 'tabla'].includes(params.get('vista') || '') ? params.get('vista') : 'votar') as View

  const leagueId = league?.id
  const enabled = !!league?.quiniela_enabled
  const includePlayoffs = league?.quiniela_playoffs !== false
  const lockMode = league?.quiniela_lock === 'matchday' ? 'matchday' : 'match'

  const [session, setSession] = useState<QSession | null>(() => (leagueId ? loadSession(leagueId) : null))
  const [jornadas, setJornadas] = useState<Jornada[] | null>(null)
  const [picks, setPicks] = useState<Record<string, QPick>>({})
  const [drafts, setDrafts] = useState<Record<string, Draft | null>>({})
  const [crowd, setCrowd] = useState<Record<string, { local: number; visit: number }>>({})
  const [board, setBoard] = useState<{ key: string; rows: Row[] } | null>(null)
  const [pickedDate, setPickedDate] = useState<string | null>(null)
  const [scope, setScope] = useState<'temporada' | 'jornada'>('temporada')
  const [nick, setNick] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  // Cada minuto se revisa qué partidos ya se cerraron.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => { if (leagueId) setSession(loadSession(leagueId)) }, [leagueId])

  // Partidos de la temporada (todas las categorías), agrupados por jornada.
  useEffect(() => {
    if (!categories?.length) { setJornadas([]); return }
    let alive = true
    ;(async () => {
      try {
        const catName = new Map<string, string>(categories.map(c => [String(c.id), String(c.name)]))
        const mds = await getMatchDaysByCategoryIds(categories.map(c => c.id))
        const games: Game[] = mds.length ? await getMatchesByMatchDayIds(mds.map(md => md.id)) : []
        const mdById = new Map<string, { date?: string; name: string; category_id: number | string }>(mds.map(md => [String(md.id), md]))
        const byDate = new Map<string, Jornada>()
        for (const g of games) {
          if (!isEligible(g, includePlayoffs)) continue
          const md = mdById.get(String(g.matchday_id))
          const date = String(md?.date || '').slice(0, 10)
          if (!date) continue
          if (!byDate.has(date)) byDate.set(date, { date, name: md.name, games: [] })
          byDate.get(date)!.games.push({ ...g, date: g.date || date, categoryName: categories.length > 1 ? catName.get(String(md.category_id)) : undefined })
        }
        const list = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
        list.forEach(j => j.games.sort((a, b) => `${a.date}${a.hour}`.localeCompare(`${b.date}${b.hour}`)))
        if (alive) setJornadas(list)
      } catch (err) {
        console.error(err)
        if (alive) setJornadas([])
      }
    })()
    return () => { alive = false }
  }, [categories, includePlayoffs])

  // Mis votos.
  useEffect(() => {
    if (!session || !leagueId) { setPicks({}); return }
    let alive = true
    getMyPicks(session)
      .then(rows => {
        if (!alive) return
        const map: Record<string, QPick> = {}
        rows.forEach((r: { match_id: number; pick: Side; local_score: number | null; visit_score: number | null }) => { map[String(r.match_id)] = r })
        setPicks(map)
      })
      .catch(err => {
        if (sessionLost(err)) { clearSession(leagueId); setSession(null); toast.error(err.message) }
        else console.error(err)
      })
    return () => { alive = false }
  }, [session, leagueId, toast])

  const lockOf = (j: Jornada) => (lockMode === 'matchday' ? jornadaStart(j.games, j.date) : null)
  const openJornada = (jornadas || []).find(j => j.games.some(g => !isLocked(g, now, lockOf(j))))
  const playedJornadas = (jornadas || []).filter(j => j.games.some(g => g.status === 'Terminado'))
  const lastPlayed = playedJornadas[playedJornadas.length - 1]

  const defaultDate = view === 'votar' ? openJornada?.date : (lastPlayed || openJornada)?.date
  const current = (jornadas || []).find(j => j.date === (pickedDate || defaultDate)) || null

  // Cómo votó la gente (solo partidos cerrados).
  const lockedIds = current ? current.games.filter(g => isLocked(g, now, lockOf(current))).map(g => g.id).join(',') : ''
  useEffect(() => {
    if (!enabled || !lockedIds) { setCrowd({}); return }
    let alive = true
    getCrowd(lockedIds.split(','))
      .then(rows => {
        if (!alive) return
        const map: Record<string, { local: number; visit: number }> = {}
        rows.forEach((r: { match_id: number; local_votes: number; visit_votes: number }) => { map[String(r.match_id)] = { local: r.local_votes, visit: r.visit_votes } })
        setCrowd(map)
      })
      .catch(err => console.error(err))
    return () => { alive = false }
  }, [enabled, lockedIds])

  // Tabla de aciertos.
  const boardKey = `${season?.id}|${scope === 'jornada' ? current?.date || '' : ''}`
  useEffect(() => {
    if (!enabled || !season?.id || view !== 'tabla') return
    let alive = true
    getLeaderboard(season.id, scope === 'jornada' ? current?.date || null : null)
      .then(rows => { if (alive) setBoard({ key: boardKey, rows }) })
      .catch(err => { console.error(err); if (alive) setBoard({ key: boardKey, rows: [] }) })
    return () => { alive = false }
  }, [enabled, season?.id, view, scope, current?.date, boardKey])

  // Lugar en la temporada (para "Mis aciertos").
  const [seasonRows, setSeasonRows] = useState<Row[]>([])
  useEffect(() => {
    if (!enabled || !season?.id || view !== 'aciertos' || !session) return
    let alive = true
    Promise.all([getLeaderboard(season.id, null), current ? getLeaderboard(season.id, current.date) : Promise.resolve([])])
      .then(([all, week]) => { if (alive) { setSeasonRows(all); setBoard({ key: `week|${current?.date}`, rows: week }) } })
      .catch(err => console.error(err))
    return () => { alive = false }
  }, [enabled, season?.id, view, session, current])

  if (!league) return <Loader show />

  function go(next: View) {
    setPickedDate(null)
    const p = new URLSearchParams(params)
    if (next === 'votar') p.delete('vista'); else p.set('vista', next)
    setParams(p, { replace: true })
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault()
    const msg = nicknameError(nick)
    if (msg) { setError(msg); return }
    try {
      setBusy(true)
      setError('')
      const res = await joinQuiniela(league.id, nick)
      const s = { playerId: res.player_id, token: res.token, nickname: res.nickname }
      saveSession(league.id, s)
      setSession(s)
      toast.success(`¡Listo, ${res.nickname}! Ya puedes votar.`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function leave() {
    clearSession(league.id)
    setSession(null)
    setPicks({})
    setDrafts({})
  }

  const draftOf = (g: Game): Draft | null => {
    const id = String(g.id)
    if (id in drafts) return drafts[id]
    const p = picks[id]
    return p ? { pick: p.pick, ls: p.local_score == null ? '' : String(p.local_score), vs: p.visit_score == null ? '' : String(p.visit_score) } : null
  }
  const setDraft = (g: Game, d: Draft | null) => setDrafts(prev => ({ ...prev, [String(g.id)]: d }))
  const choose = (g: Game, side: Side) => {
    const d = draftOf(g)
    setDraft(g, d?.pick === side ? null : { pick: side, ls: d?.ls || '', vs: d?.vs || '' })
  }
  const dirtyIds = Object.keys(drafts)

  async function handleSave() {
    if (!session || !dirtyIds.length) return
    const payload = dirtyIds.map(id => {
      const d = drafts[id]
      const ls = d ? num(d.ls) : null
      const vs = d ? num(d.vs) : null
      return { match_id: Number(id), pick: d?.pick ?? null, local_score: ls != null && vs != null ? ls : null, visit_score: ls != null && vs != null ? vs : null }
    })
    try {
      setBusy(true)
      const res = await savePicks(session, payload)
      const next = { ...picks }
      payload.forEach(p => {
        if (p.pick) next[String(p.match_id)] = { pick: p.pick, local_score: p.local_score, visit_score: p.visit_score }
        else delete next[String(p.match_id)]
      })
      setPicks(next)
      setDrafts({})
      toast.success(res?.locked ? `Guardado. ${res.locked} partido${res.locked === 1 ? '' : 's'} ya había empezado y no cambió.` : 'Quiniela guardada')
    } catch (err) {
      if (sessionLost(err)) leave()
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function share(text: string) {
    const url = `${window.location.origin}/${league.slug}/quiniela`
    try {
      if (navigator.share) await navigator.share({ text, url })
      else { await navigator.clipboard.writeText(`${text} ${url}`); toast.success('Copiado para compartir') }
    } catch { /* cancelado */ }
  }

  const header = (
    <header className="qn-head">
      <div className="qn-head-top">
        <span className="qn-eyebrow">Quiniela{season?.name ? ` · ${season.name}` : ''}</span>
        {session && (
          <button type="button" className="qn-me" onClick={leave} title="Salir de este apodo en este celular">
            @{session.nickname}<span aria-hidden="true">✕</span><span className="fs-sr-only">Salir</span>
          </button>
        )}
      </div>
      <h1 className="qn-title">{view === 'tabla' ? 'Tabla de aciertos' : current?.name || 'Quiniela'}</h1>
      {view !== 'tabla' && current && (
        <p className="qn-sub">
          {shortPlayDate(current.date)}
          {view === 'votar' ? (lockMode === 'matchday' ? ' · se cierra al empezar la jornada' : ' · cada partido se cierra a su hora') : ''}
        </p>
      )}
      <Segmented options={VIEWS} value={view} onChange={go} label="Sección de la quiniela" />
    </header>
  )

  if (!enabled) {
    return (
      <main className="qn-container">
        <header className="qn-head">
          <span className="qn-eyebrow">Quiniela</span>
          <h1 className="qn-title">Quiniela</h1>
        </header>
        <p className="qn-empty">La quiniela no está activa en esta liga.</p>
      </main>
    )
  }

  const jornadaPicker = jornadas && jornadas.length > 1 && (
    <label className="qn-jpick">
      <span className="fs-sr-only">Jornada</span>
      <select className="fs-input" value={current?.date || ''} onChange={e => setPickedDate(e.target.value)}>
        {jornadas.map(j => <option key={j.date} value={j.date}>{j.name} · {shortPlayDate(j.date)}</option>)}
      </select>
    </label>
  )

  return (
    <main className="qn-container">
      {header}

      {jornadas === null ? <Loader show /> : (
        <>
          {view === 'votar' && (
            !session ? (
              <form className="qn-join" onSubmit={handleJoin}>
                <h2 className="qn-h2">Elige tu apodo</h2>
                <p className="qn-help">Sin cuenta ni correo. Tu apodo sale en la tabla de aciertos y se queda guardado en este celular.</p>
                <Field label="Apodo" value={nick} maxLength={20} autoComplete="nickname" placeholder="Ej. ElProfeFlag" onChange={e => { setNick(e.target.value); setError('') }} error={error || undefined} />
                <Button type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar a la quiniela'}</Button>
              </form>
            ) : !current ? (
              <p className="qn-empty">No hay partidos por votar por ahora. <button type="button" className="qn-link" onClick={() => go('tabla')}>Ver la tabla</button></p>
            ) : (
              <>
                {jornadaPicker}
                <ol className="qn-games">
                  {current.games.map((g, i) => {
                    const locked = isLocked(g, now, lockOf(current))
                    const d = draftOf(g)
                    const votes = locked ? crowdShare(crowd[String(g.id)]?.local || 0, crowd[String(g.id)]?.visit || 0) : null
                    const crowdSide = votes ? (votes.local >= votes.visit ? { name: g.local_team.name, pct: votes.local } : { name: g.visit_team.name, pct: votes.visit }) : null
                    const result = g.status === 'Terminado' ? pickOutcome(g, picks[String(g.id)]) : null
                    const state = g.status === 'Pospuesto' ? 'Pospuesto' : locked ? (g.status === 'Terminado' ? 'Final' : 'Cerrado') : d ? 'Elegido' : 'Sin elegir'
                    return (
                      <li key={g.id} className={`qn-game${locked ? ' is-locked' : ''}`} style={{ '--i': i } as CSSProperties}>
                        <div className="qn-game-meta">
                          <span>{[g.date !== current.date ? `Reprogramado · ${shortPlayDate(g.date)}` : null, hhmm(g.hour), g.field?.name, g.categoryName].filter(Boolean).join(' · ')}</span>
                          <b className={`qn-state is-${state === 'Elegido' ? 'on' : state === 'Sin elegir' ? 'todo' : 'off'}`}>{state}</b>
                        </div>
                        <div className="qn-sides" role="group" aria-label={`${g.local_team.name} contra ${g.visit_team.name}`}>
                          {(['local', 'visit'] as const).map(side => {
                            const team = side === 'local' ? g.local_team : g.visit_team
                            const on = d?.pick === side
                            return (
                              <button
                                key={side}
                                type="button"
                                className={`qn-side${on ? ' is-on' : ''}`}
                                aria-pressed={on}
                                disabled={locked}
                                onClick={() => choose(g, side)}
                                style={{ '--team': team.primary_color || 'var(--ink)' } as CSSProperties}
                              >
                                <i aria-hidden="true" />{team.name}
                                {g.status === 'Terminado' && <span className="qn-pts">{side === 'local' ? g.local_points : g.visit_points}</span>}
                              </button>
                            )
                          })}
                        </div>
                        {!locked && d && (
                          <div className="qn-score">
                            <span>Marcador (opcional, para desempate)</span>
                            <input className="fs-input" inputMode="numeric" maxLength={3} value={d.ls} aria-label={`Puntos de ${g.local_team.name}`} onChange={e => setDraft(g, { ...d, ls: e.target.value.replace(/\D/g, '') })} />
                            <span aria-hidden="true">–</span>
                            <input className="fs-input" inputMode="numeric" maxLength={3} value={d.vs} aria-label={`Puntos de ${g.visit_team.name}`} onChange={e => setDraft(g, { ...d, vs: e.target.value.replace(/\D/g, '') })} />
                          </div>
                        )}
                        {locked && (crowdSide || result) && (
                          <p className="qn-note">
                            {result === 'hit' && <b className="qn-hit">¡Atinaste! </b>}
                            {result === 'miss' && <b className="qn-miss">Fallaste. </b>}
                            {crowdSide && <>El {crowdSide.pct}% votó por <b>{crowdSide.name}</b>.</>}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ol>
                <div className="qn-savebar">
                  <p>
                    <b>{current.games.filter(g => draftOf(g)).length} de {current.games.length}</b> elegidos
                    <span>Puedes cambiar hasta que empiece {lockMode === 'matchday' ? 'la jornada' : 'cada partido'}</span>
                  </p>
                  <Button variant="accent" onClick={handleSave} disabled={busy || !dirtyIds.length}>{busy ? 'Guardando…' : dirtyIds.length ? 'Guardar' : 'Guardado'}</Button>
                </div>
              </>
            )
          )}

          {view === 'aciertos' && (
            !session ? (
              <p className="qn-empty">Elige un apodo en <button type="button" className="qn-link" onClick={() => go('votar')}>Votar</button> para ver tus aciertos.</p>
            ) : !current ? (
              <p className="qn-empty">Todavía no hay jornadas.</p>
            ) : (() => {
              const { hits, decided } = summarize(current.games, picks)
              const voted = current.games.filter(g => picks[String(g.id)]).length
              const weekRows = board?.key === `week|${current.date}` ? board.rows : []
              const weekPos = weekRows.findIndex(r => r.player_id === session.playerId)
              const mine = seasonRows.find(r => r.player_id === session.playerId)
              return (
                <>
                  {jornadaPicker}
                  <section className="qn-hero">
                    <div className="qn-big">{hits}<small>/{decided || voted}</small></div>
                    <p>
                      <b>{hits} punto{hits === 1 ? '' : 's'}</b>
                      {weekPos >= 0 && <> · lugar {weekPos + 1} de {weekRows.length} en la jornada</>}
                      {mine && <><br />{mine.points} punto{mine.points === 1 ? '' : 's'} en la temporada</>}
                    </p>
                  </section>
                  {voted === 0 && <p className="qn-empty">No votaste en esta jornada.</p>}
                  <ul className="qn-results">
                    {current.games.filter(g => picks[String(g.id)]).map(g => {
                      const p = picks[String(g.id)]
                      const o = pickOutcome(g, p)
                      const gap = scoreGap(g, p)
                      const chosen = p.pick === 'local' ? g.local_team.name : g.visit_team.name
                      return (
                        <li key={g.id} className={`qn-res is-${g.status === 'Pospuesto' ? 'postponed' : o}`}>
                          <div>
                            <b>
                              {g.status === 'Terminado' ? `${g.local_team.name} ${g.local_points} – ${g.visit_points} ${g.visit_team.name}` : `${g.local_team.name} vs ${g.visit_team.name}`}
                              {g.forfeit && <span className="qn-chip is-forfeit">Forfeit</span>}
                            </b>
                            <span>
                              Elegiste <b>{chosen}</b>
                              {p.local_score != null && p.visit_score != null && <> · tu marcador {p.local_score}–{p.visit_score}{gap === 0 ? <b className="qn-hit"> ¡exacto!</b> : gap != null ? ` (a ${gap} punto${gap === 1 ? '' : 's'})` : ''}</>}
                              {o === 'void' && ' · empate o nadie se presentó: no cuenta'}
                              {g.status === 'Pospuesto' && ' · tu voto cuenta cuando se juegue'}
                            </span>
                          </div>
                          <span className="qn-mark" aria-label={o === 'hit' ? 'Acierto' : o === 'miss' ? 'Fallo' : g.status === 'Pospuesto' ? 'Pospuesto' : 'Pendiente'}>
                            {o === 'hit' ? '✓' : o === 'miss' ? '✕' : g.status === 'Pospuesto' ? 'Pospuesto' : '…'}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                  {voted > 0 && decided > 0 && (
                    <Button variant="ghost" onClick={() => share(`Atiné ${hits} de ${decided} en la ${current.name} de la quiniela de ${league.name}.`)}>Compartir mis aciertos</Button>
                  )}
                </>
              )
            })()
          )}

          {view === 'tabla' && (
            <>
              <div className="qn-scope">
                <Segmented
                  options={[{ value: 'temporada' as const, label: 'Temporada' }, { value: 'jornada' as const, label: current?.name || 'Jornada' }]}
                  value={scope}
                  onChange={setScope}
                  label="Periodo"
                  block
                />
                {scope === 'jornada' && jornadaPicker}
              </div>
              {board?.key !== boardKey ? <Loader show /> : board.rows.length === 0 ? (
                <p className="qn-empty">Todavía no hay votos{scope === 'jornada' ? ' en esta jornada' : ''}.</p>
              ) : (
                <div className="qn-table" role="table" aria-label="Tabla de aciertos">
                  <div className="qn-tr is-head" role="row"><span role="columnheader">#</span><span role="columnheader">Apodo</span><span role="columnheader">Pts</span><span role="columnheader">Dif.</span></div>
                  {board.rows.map((r, i) => {
                    const me = r.player_id === session?.playerId
                    return (
                      <div key={r.player_id} className={`qn-tr${me ? ' is-me' : ''}`} role="row" style={{ '--i': Math.min(i, 20) } as CSSProperties}>
                        <b role="cell">{i + 1}</b>
                        <span role="cell">{r.nickname}{me ? ' (tú)' : ''}</span>
                        <b role="cell">{r.points}</b>
                        <span role="cell">{r.diff ?? '—'}</span>
                      </div>
                    )
                  })}
                </div>
              )}
              <p className="qn-help">
                1 punto por cada ganador que atines. <b>Dif.</b> = qué tan cerca quedaron tus marcadores (menos es mejor); desempata a quien tiene los mismos puntos. Si no pusiste marcador, vas después.
                {!session && <> <Link to={`/${league.slug}/quiniela`}>Entra con tu apodo</Link> para jugar.</>}
              </p>
            </>
          )}
        </>
      )}
    </main>
  )
}

export default Quiniela
