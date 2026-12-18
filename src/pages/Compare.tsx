import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import Loader from '../components/common/Loader'
import TeamLogo from '../components/common/TeamLogo'
import ScoreLine from '../components/match/ScoreLine'
import CategorySwitcher from '../components/filters/CategorySwitcher'
import { SectionHeader, Segmented } from '../components/ui'

import { useLeague } from '../context/LeagueContext'
import { useCategory } from '../context/CategoryContext'
import { useSeason } from '../context/SeasonContext'

import { getTeamsByCategoryId } from '../services/team.service'
import { getMatchDaysByCategoryId } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'
import { getIndividualStatsByCategory } from '../services/individual_stats.service'
import { getAttendanceByPlayerId } from '../services/attendance.service'

import { barShare, comparePlayers, compareTeams, edgeOf, headToHead, recentForm, tally } from '../utils/compare'
import type { FormResult, Metric } from '../utils/compare'
import { calculateTable } from '../utils/calculateTable'
import { countsForStandings } from '../utils/matchStages'
import { getContrastText, isValidHex } from '../utils/colorMath'
import { sortPlayersByNumber } from '../utils/sortPlayers'
import { parseLocalDate } from '../utils/parseLocalDate'
import { ALL_STAT_KEYS, getStatKeys, getStatLabels } from '../constants/statFields'

import './Compare.css'

// Mejoras · A7 — Comparador: dos equipos o dos jugadores de la misma
// categoría, lado a lado. La URL guarda la comparación (?tipo=&a=&b=) para
// poder compartirla.

type Kind = 'equipos' | 'jugadores'
type Team = {
  id: number | string
  name: string
  logo_url?: string | null
  primary_color?: string | null
  division_id?: number | string | null
  active?: boolean
  Player?: Player[]
}
type Player = { id: number | string; name: string; number?: number | string | null; position?: string | null; image_url?: string | null; active?: boolean }
type PlayerWithTeam = Player & { team: Team }
type Attendance = { present: number; total: number }
type MatchRow = Parameters<typeof ScoreLine>[0]['match'] & {
  id: number | string
  type?: string | null
  date?: string | null
  hour?: string | null
  local_team: { id: number | string; name: string }
  visit_team: { id: number | string; name: string }
}

const KIND_OPTIONS = [
  { value: 'equipos' as const, label: 'Equipos' },
  { value: 'jugadores' as const, label: 'Jugadores' },
]

function colorVars(hex: string | null | undefined, fallback: string) {
  const bg = isValidHex(hex ?? undefined) ? (hex as string) : fallback
  return { '--cmp-bg': bg, '--cmp-fg': getContrastText(bg) } as CSSProperties
}

const NO_MATCHES: MatchRow[] = []
const NO_STATS: Record<string, unknown>[] = []

const sameId = (x: unknown, y: unknown) => x != null && y != null && String(x) === String(y)

function Compare() {
  const { league } = useLeague()
  const { categories, category, setCategory } = useCategory()
  const { season } = useSeason()
  const [params, setParams] = useSearchParams()
  const statLabels = getStatLabels(league)

  const kind: Kind = params.get('tipo') === 'jugadores' ? 'jugadores' : 'equipos'
  const catParam = params.get('cat')

  const [data, setData] = useState<{ categoryId: unknown; teams: Team[]; matches: MatchRow[]; stats: Record<string, unknown>[] } | null>(null)
  const [attendance, setAttendance] = useState<Record<string, Attendance | null>>({})

  // Si el enlace trae otra categoría (desde el perfil de un equipo), se cambia a esa.
  useEffect(() => {
    if (!catParam || !categories?.length || sameId(category?.id, catParam)) return
    const target = categories.find(c => sameId(c.id, catParam))
    if (target) setCategory(target)
  }, [catParam, categories, category?.id, setCategory])

  useEffect(() => {
    if (!category?.id) return
    let alive = true
    const categoryId = category.id
    Promise.all([
      getTeamsByCategoryId(categoryId),
      getMatchDaysByCategoryId(categoryId).then(mds => (mds.length ? getMatchesByMatchDayIds(mds.map(md => md.id)) : [])),
      getIndividualStatsByCategory(categoryId)
    ])
      .then(([teams, matches, stats]) => {
        if (alive) setData({ categoryId, teams: teams || [], matches: matches || [], stats: stats || [] })
      })
      .catch(err => console.error(err))
    return () => { alive = false }
  }, [category?.id])

  const ready = data && sameId(data.categoryId, category?.id)
  const teams = useMemo(() => (ready ? data.teams.filter(t => t.active !== false) : []), [ready, data])
  const matches = ready ? data.matches : NO_MATCHES
  const stats = ready ? data.stats : NO_STATS

  // Equipos ordenados como en la tabla (para el selector y la sugerencia inicial).
  const ranked = useMemo(() => {
    if (!ready) return []
    const table = calculateTable((data.matches as { type?: string }[]).filter(m => countsForStandings(m.type)), data.teams, league?.tiebreaker_config)
    const pos = new Map<string, number>(table.map((r: { id: unknown }, i: number) => [String(r.id), i]))
    return [...teams].sort((x, y) => (pos.get(String(x.id)) ?? 999) - (pos.get(String(y.id)) ?? 999))
  }, [ready, data, teams, league?.tiebreaker_config])

  const players: PlayerWithTeam[] = useMemo(
    () => ranked.flatMap(t => sortPlayersByNumber((t.Player || []).filter(p => p.active)).map((p: Player) => ({ ...p, team: t }))),
    [ranked]
  )

  // Sugerencia si no hay selección: los dos primeros de la tabla / los dos con más jugadas.
  const suggestedPlayers = useMemo(() => {
    const totals = new Map<string, number>()
    ;(stats as Record<string, unknown>[]).forEach(r => {
      const id = String((r.player as { id?: unknown } | null)?.id ?? '')
      if (!id) return
      totals.set(id, (totals.get(id) || 0) + ALL_STAT_KEYS.reduce((s, k) => s + (Number(r[k]) || 0), 0))
    })
    return [...players].sort((x, y) => (totals.get(String(y.id)) || 0) - (totals.get(String(x.id)) || 0)).slice(0, 2)
  }, [players, stats])

  const options: { id: string }[] = kind === 'equipos'
    ? ranked.map(t => ({ id: String(t.id) }))
    : players.map(p => ({ id: String(p.id) }))
  const valid = (id: string | null) => (id && options.some(o => o.id === id) ? id : null)
  const fallback = kind === 'equipos' ? ranked.slice(0, 2).map(t => String(t.id)) : suggestedPlayers.map(p => String(p.id))
  const aId = valid(params.get('a')) ?? (params.get('a') ? null : fallback[0] ?? null)
  const bIdRaw = valid(params.get('b')) ?? (params.get('b') ? null : fallback.find(id => id !== aId) ?? null)
  const bId = bIdRaw === aId ? null : bIdRaw

  function update(next: Partial<Record<'tipo' | 'a' | 'b', string | null>>) {
    setParams(prev => {
      const p = new URLSearchParams(prev)
      p.delete('cat')
      Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)))
      return p
    }, { replace: true })
  }
  const changeKind = (k: Kind) => update({ tipo: k === 'equipos' ? null : k, a: null, b: null })
  const pick = (side: 'a' | 'b', id: string) => update({ a: side === 'a' ? id : aId, b: side === 'b' ? id : bId })
  const swap = () => update({ a: bId, b: aId })

  // Asistencia de los dos jugadores elegidos.
  const playerA = kind === 'jugadores' ? players.find(p => sameId(p.id, aId)) : undefined
  const playerB = kind === 'jugadores' ? players.find(p => sameId(p.id, bId)) : undefined
  useEffect(() => {
    const ids = [playerA?.id, playerB?.id].filter(id => id != null).map(String)
    let alive = true
    ids.forEach(id => {
      getAttendanceByPlayerId(id)
        .then(rows => {
          if (!alive) return
          const list = rows || []
          setAttendance(prev => ({ ...prev, [id]: { present: list.filter(r => r.present).length, total: list.length } }))
        })
        .catch(err => console.error(err))
    })
    return () => { alive = false }
  }, [playerA?.id, playerB?.id])

  const teamA = kind === 'equipos' ? ranked.find(t => sameId(t.id, aId)) : playerA?.team
  const teamB = kind === 'equipos' ? ranked.find(t => sameId(t.id, bId)) : playerB?.team

  let metrics: Metric[] = []
  let h2h: ReturnType<typeof headToHead<MatchRow>> | null = null
  let form: [FormResult[], FormResult[]] | null = null
  if (ready && aId && bId) {
    if (kind === 'equipos') {
      metrics = compareTeams({
        aId, bId, teams: data.teams, matches, statRows: stats, statKeys: getStatKeys(league), statLabels,
        tiebreakerConfig: league?.tiebreaker_config
      }).metrics
      h2h = headToHead(aId, bId, matches)
      form = [recentForm(aId, matches), recentForm(bId, matches)]
    } else {
      metrics = comparePlayers({
        aId, bId, statRows: stats, statKeys: getStatKeys(league), statLabels,
        attendance: { a: attendance[aId] ?? null, b: attendance[bId] ?? null }
      }).metrics
    }
  }
  const score = tally(metrics)
  const nameA = kind === 'equipos' ? teamA?.name : playerA?.name
  const nameB = kind === 'equipos' ? teamB?.name : playerB?.name

  const shortDate = (date?: string | null) => {
    const d = parseLocalDate(date)
    return d ? d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : ''
  }

  const picker = (side: 'a' | 'b', value: string | null, other: string | null) => (
    <label className="cmp-pick" style={colorVars((side === 'a' ? teamA : teamB)?.primary_color, side === 'a' ? '#2A2A30' : '#55555F')}>
      <span className="cmp-pick-label">{side === 'a' ? 'Primero' : 'Segundo'}</span>
      <select value={value ?? ''} onChange={e => pick(side, e.target.value)} aria-label={`${kind === 'equipos' ? 'Equipo' : 'Jugador'} ${side === 'a' ? 'uno' : 'dos'}`}>
        <option value="" disabled>Elige…</option>
        {kind === 'equipos'
          ? ranked.map(t => (
              <option key={t.id} value={String(t.id)} disabled={sameId(t.id, other)}>{t.name}</option>
            ))
          : ranked.map(t => (
              <optgroup key={t.id} label={t.name}>
                {players.filter(p => sameId(p.team.id, t.id)).map(p => (
                  <option key={p.id} value={String(p.id)} disabled={sameId(p.id, other)}>
                    {p.number != null && p.number !== '' ? `#${p.number} ` : ''}{p.name}
                  </option>
                ))}
              </optgroup>
            ))}
      </select>
    </label>
  )

  const hero = (side: 'a' | 'b') => {
    const team = side === 'a' ? teamA : teamB
    const player = side === 'a' ? playerA : playerB
    const won = side === 'a' ? score.a > score.b : score.b > score.a
    const count = side === 'a' ? score.a : score.b
    if (!team) return <div className={`cmp-side is-${side} is-empty`}>Elige {kind === 'equipos' ? 'un equipo' : 'un jugador'}</div>
    const to = kind === 'equipos' ? `/${league?.slug}/equipos/${team.id}` : `/${league?.slug}/jugadores/${player?.id}`
    return (
      <Link to={to} className={`cmp-side is-${side}${won ? ' is-ahead' : ''}`} style={colorVars(team.primary_color, side === 'a' ? '#2A2A30' : '#55555F')}>
        {kind === 'equipos' ? (
          <TeamLogo logoUrl={team.logo_url} name={team.name} alt="" className="cmp-logo" />
        ) : (
          <span className="cmp-number" aria-hidden="true">{player?.number ?? '–'}</span>
        )}
        <span className="cmp-name">{kind === 'equipos' ? team.name : player?.name}</span>
        {kind === 'jugadores' && <span className="cmp-sub">{[team.name, player?.position].filter(Boolean).join(' · ')}</span>}
        {metrics.length > 0 && (
          <span className="cmp-count">
            <b className="fs-num">{count}</b> de {metrics.length}
          </span>
        )}
      </Link>
    )
  }

  return (
    <div className="app-layout">
      <Loader show={!ready && !!category} label="Cargando..." />
      <main className="cmp-container">
        <CategorySwitcher
          categories={categories}
          active={category}
          onChange={c => { setCategory(c); update({ a: null, b: null }) }}
          title="Comparar"
          eyebrow={season?.name}
        />

        <div className="cmp-controls">
          <Segmented options={KIND_OPTIONS} value={kind} onChange={changeKind} label="Qué comparar" />
          <div className="cmp-picks">
            {picker('a', aId, bId)}
            <button type="button" className="cmp-swap" onClick={swap} disabled={!aId || !bId} aria-label="Intercambiar">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M7 7h13l-4-4M17 17H4l4 4" /></svg>
            </button>
            {picker('b', bId, aId)}
          </div>
        </div>

        {ready && options.length < 2 ? (
          <p className="cmp-empty">Esta categoría todavía no tiene suficientes {kind} para comparar.</p>
        ) : (
          <>
            <section className="cmp-hero" aria-label="Comparación">
              {hero('a')}
              <span className="cmp-vs" aria-hidden="true">VS</span>
              {hero('b')}
            </section>

            {metrics.length > 0 && (
              <section className="cmp-section">
                <SectionHeader
                  title="Cara a cara"
                  eyebrow={kind === 'equipos' ? 'Tabla de temporada regular · estadísticas de toda la temporada' : 'Totales de la temporada'}
                />
                <ul className="cmp-rows" style={{ ...colorVars(teamA?.primary_color, '#2A2A30'), '--cmp-b': isValidHex(teamB?.primary_color ?? undefined) ? teamB?.primary_color : '#55555F' } as CSSProperties}>
                  {metrics.map((m, i) => {
                    const edge = edgeOf(m)
                    const [wa, wb] = barShare(m)
                    return (
                      <li key={m.key} className="cmp-row fs-rise" style={{ '--i': Math.min(i, 10) } as CSSProperties}>
                        <div className={`cmp-val is-a${edge === 'a' ? ' is-win' : ''}`}>
                          <span className="cmp-num fs-num">{m.aText ?? m.a}</span>
                          {m.aNote && <span className="cmp-note">{m.aNote}</span>}
                        </div>
                        <div className="cmp-mid">
                          <span className="cmp-label">{m.label}{m.better === 'low' && <span className="cmp-hint"> · menos es mejor</span>}</span>
                          <div className="cmp-bars" aria-hidden="true">
                            <span className="cmp-bar is-a" style={{ '--w': wa } as CSSProperties} />
                            <span className="cmp-bar is-b" style={{ '--w': wb } as CSSProperties} />
                          </div>
                        </div>
                        <div className={`cmp-val is-b${edge === 'b' ? ' is-win' : ''}`}>
                          <span className="cmp-num fs-num">{m.bText ?? m.b}</span>
                          {m.bNote && <span className="cmp-note">{m.bNote}</span>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
                <p className="cmp-verdict">
                  {score.a === score.b
                    ? `Parejos: ${score.a} renglones cada uno.`
                    : `${score.a > score.b ? nameA : nameB} va arriba en ${Math.max(score.a, score.b)} de ${metrics.length} renglones.`}
                </p>
              </section>
            )}

            {kind === 'equipos' && form && teamA && teamB && (form[0].length > 0 || form[1].length > 0) && (
              <section className="cmp-section">
                <SectionHeader title="Racha" eyebrow="Últimos 5 partidos, el más reciente a la derecha" />
                <div className="cmp-form">
                  {[teamA, teamB].map((t, s) => (
                    <div key={t.id} className="cmp-form-team">
                      <span className="cmp-form-name">{t.name}</span>
                      <span className="cmp-form-list">
                        {form[s].length === 0 && <span className="cmp-note">Sin partidos</span>}
                        {form[s].map((r, k) => (
                          <span key={k} className={`cmp-chip is-${r}`} title={r === 'G' ? 'Ganó' : r === 'P' ? 'Perdió' : 'Empató'}>{r}</span>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {kind === 'equipos' && h2h && teamA && teamB && (
              <section className="cmp-section">
                <SectionHeader
                  title="Entre ellos"
                  eyebrow={h2h.played.length
                    ? `${teamA.name} ${h2h.aWins} · ${teamB.name} ${h2h.bWins}${h2h.draws ? ` · ${h2h.draws} empate${h2h.draws === 1 ? '' : 's'}` : ''}`
                    : undefined}
                />
                {h2h.played.length === 0 && !h2h.next && <p className="cmp-empty">Todavía no se han enfrentado esta temporada.</p>}
                <div className="cmp-h2h">
                  {[...h2h.played].reverse().map(m => (
                    <ScoreLine key={m.id} match={m} size="sm" resultFor={teamA.id} meta={[m.type && m.type !== 'Regular' ? m.type : null, shortDate(m.date)].filter(Boolean).join(' · ')} />
                  ))}
                  {h2h.next && (
                    <ScoreLine match={h2h.next} size="sm" meta={`Próximo · ${[shortDate(h2h.next.date), h2h.next.hour?.slice(0, 5)].filter(Boolean).join(' · ')}`} />
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export default Compare
