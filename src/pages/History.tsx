import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { useSearchParams } from 'react-router-dom'

import Loader from '../components/common/Loader'
import TeamLogo from '../components/common/TeamLogo'
import { SectionHeader, Segmented } from '../components/ui'
import RecordsExportPanel from '../components/history/RecordsExportPanel'

import { useLeague } from '../context/LeagueContext'
import { useSeason } from '../context/SeasonContext'
import { useCategory } from '../context/CategoryContext'
import { useAuth } from '../context/AuthContext'

import { getSeasonResultsByLeague } from '../services/history.service'
import {
  allTimeRecords, filterResults, hallOfFame, historyFilters, historySummary, titleNumber, titlesByTeam
} from '../utils/history'
import type { SeasonResult, StatField } from '../utils/history'
import { categoryKey } from '../utils/seasonClose'
import { getContrastText, isValidHex } from '../utils/colorMath'
import { parseLocalDate } from '../utils/parseLocalDate'
import { getStatKeys, getStatLabels } from '../constants/statFields'

import './History.css'

// Mejoras · A8 — Historia de la liga: campeón vigente, palmarés, salón de la
// fama, récords y títulos por equipo. Solo lee las temporadas CERRADAS
// (SeasonResult); las temporadas pasadas no se pueden abrir completas.

const ORDINAL = ['', '1er', '2º', '3er', '4º', '5º', '6º', '7º', '8º', '9º', '10º']
const ordinal = (n: number) => ORDINAL[n] || `${n}º`

function teamVars(hex: string | null | undefined, fallback = '#2A2A30') {
  const bg = isValidHex(hex ?? undefined) ? (hex as string) : fallback
  return { '--hx-bg': bg, '--hx-fg': getContrastText(bg) } as CSSProperties
}

const yearOf = (r: SeasonResult) => (r.ended_on || '').slice(0, 4)

function History() {
  const { league } = useLeague()
  const { season } = useSeason()
  const { category } = useCategory()
  const [params, setParams] = useSearchParams()
  const statLabels = getStatLabels(league)
  const statKeys = getStatKeys(league) as StatField[]

  const [results, setResults] = useState<SeasonResult[] | null>(null)
  const [stat, setStat] = useState<StatField>(statKeys[0])
  const { user } = useAuth()
  const [exportMode, setExportMode] = useState<'records' | 'fame' | null>(null)

  useEffect(() => {
    if (!league?.id) return
    let alive = true
    getSeasonResultsByLeague(league.id)
      .then(rows => { if (alive) setResults((rows || []) as SeasonResult[]) })
      .catch(err => { console.error(err); if (alive) setResults([]) })
    return () => { alive = false }
  }, [league?.id])

  const all = results || []
  const filters = historyFilters(all)

  // Circuito: el de la URL, si no el de la temporada que se está viendo, si no el primero.
  const circuitParam = params.get('circuito')
  const seasonCircuit = (season as { circuit?: string | null } | null)?.circuit?.trim() || ''
  const circuit = circuitParam != null && filters.circuits.includes(circuitParam)
    ? circuitParam
    : filters.circuits.includes(seasonCircuit) ? seasonCircuit : filters.circuits[0] ?? ''
  const categories = filters.categoriesFor(circuit)
  const catParam = params.get('cat')
  const currentKey = categoryKey(category?.type)
  const catKey = categories.some(c => c.key === catParam)
    ? (catParam as string)
    : categories.some(c => c.key === currentKey) ? currentKey : categories[0]?.key ?? ''

  const list = filterResults(all, circuit, catKey)
  const summary = historySummary(list)
  const latest = list[0]
  const titles = titlesByTeam(list)
  const maxTitles = titles[0]?.count || 1
  const leaders = hallOfFame(list, stat, 10)
  const records = allTimeRecords(list)

  function setFilter(next: Record<string, string>) {
    setParams(prev => {
      const p = new URLSearchParams(prev)
      Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)))
      return p
    }, { replace: true })
  }

  const latestRow = latest?.champion ? (latest.standings || []).find(s => s.lineage_key ? s.lineage_key === latest.champion?.lineage_key : s.name === latest.champion?.name) : null
  const finalDate = latest?.final_match?.date ? parseLocalDate(latest.final_match.date)?.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : null

  return (
    <div className="app-layout">
      <Loader show={results === null} label="Cargando..." />
      <main className="hx-container">
        <header className="hx-head">
          <div>
            <span className="hx-eyebrow">{league?.name}</span>
            <h1 className="hx-title">Historia</h1>
            {list.length > 0 && (
              <p className="hx-summary">
                {summary.seasons} temporada{summary.seasons === 1 ? '' : 's'} cerrada{summary.seasons === 1 ? '' : 's'}
                {' · '}{summary.champions} {summary.champions === 1 ? 'campeón distinto' : 'campeones distintos'}
                {summary.matches ? ` · ${summary.matches.toLocaleString('es-MX')} partidos` : ''}
              </p>
            )}
          </div>
          {all.length > 0 && (
            <div className="hx-filters">
              {filters.circuits.length > 1 && (
                <Segmented
                  label="Circuito"
                  options={filters.circuits.map(c => ({ value: c || '_', label: c || 'Otras' }))}
                  value={circuit || '_'}
                  onChange={v => setFilter({ circuito: v === '_' ? '' : v, cat: '' })}
                />
              )}
              {categories.length > 1 && (
                <div className="hx-pills" role="group" aria-label="Categoría">
                  {categories.map(c => (
                    <button key={c.key} type="button" aria-pressed={c.key === catKey} className={c.key === catKey ? 'is-on' : ''} onClick={() => setFilter({ circuito: circuit, cat: c.key })}>
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </header>

        {results !== null && list.length === 0 && (
          <div className="hx-empty">
            <h2>Aún no hay historia</h2>
            <p>Cuando la liga cierre su primera temporada, aquí aparecerán el campeón, el palmarés, el salón de la fama y los récords.</p>
          </div>
        )}

        {latest && (
          <section className="hx-hero fs-rise" style={teamVars(latest.champion?.color)} aria-label="Campeón vigente">
            <div className="hx-hero-main">
              <span className="hx-hero-eyebrow">Campeón vigente · {latest.season_name} · {latest.category_name}</span>
              {latest.champion ? (
                <>
                  <span className="hx-hero-team">
                    {latest.champion.logo_url && <TeamLogo logoUrl={latest.champion.logo_url} name={latest.champion.name} alt="" className="hx-hero-logo" />}
                    <span className="fs-mask"><span>{latest.champion.name}</span></span>
                  </span>
                  <span className="hx-chips">
                    <span className="hx-chip is-solid">{ordinal(titleNumber(list, latest))} título</span>
                    {latestRow && <span className="hx-chip">Récord {latestRow.e ? `${latestRow.g}–${latestRow.p}–${latestRow.e}` : `${latestRow.g}–${latestRow.p}`}</span>}
                  </span>
                </>
              ) : (
                <span className="hx-hero-team">Sin campeón registrado</span>
              )}
            </div>
            {latest.final_match && (
              <div className="hx-hero-final">
                <span className="hx-hero-eyebrow">Final{finalDate ? ` · ${finalDate}` : ''}</span>
                {[latest.final_match.local, latest.final_match.visit]
                  .sort((a, b) => b.points - a.points)
                  .map((side, i) => (
                    <span key={side.name + i} className={`hx-final-row${i ? ' is-loser' : ''}`}>
                      <span>{side.name}</span>
                      <b className="fs-num">{side.points}</b>
                    </span>
                  ))}
              </div>
            )}
          </section>
        )}

        {list.length > 0 && (
          <section className="hx-section">
            <SectionHeader title="Palmarés" eyebrow="Campeón de cada temporada · la más reciente primero" />
            <ol className="hx-palmares">
              {list.map((r, i) => (
                <li key={r.id} className="hx-season fs-rise" style={{ ...teamVars(r.champion?.color), '--i': Math.min(i, 12) } as CSSProperties}>
                  <span className="hx-season-name">{r.season_name}{yearOf(r) && !r.season_name.includes(yearOf(r)) ? ` · ${yearOf(r)}` : ''}</span>
                  <span className="hx-season-bar" aria-hidden="true" />
                  <b className="hx-season-champ">{r.champion?.name || 'Sin campeón'}</b>
                  {r.final_match ? (
                    <span className="hx-season-score fs-num">
                      {Math.max(r.final_match.local.points, r.final_match.visit.points)}–{Math.min(r.final_match.local.points, r.final_match.visit.points)}
                    </span>
                  ) : (
                    <span className="hx-season-score">1º de la tabla</span>
                  )}
                  {r.runner_up && <span className="hx-season-runner">vs {r.runner_up.name}</span>}
                </li>
              ))}
            </ol>
          </section>
        )}

        {list.length > 0 && (
          <div className="hx-split">
            <section className="hx-section hx-fame">
              <SectionHeader
                title="Salón de la fama"
                action={
                  <Segmented
                    label="Estadística"
                    options={statKeys.map(f => ({ value: f, label: statLabels[f] }))}
                    value={stat}
                    onChange={setStat}
                  />
                }
              />
              <p className="hx-note">
                Máximos de carrera en todas las temporadas cerradas · {statLabels[stat]}
                {user && leaders.length > 0 && <> · <button type="button" className="hx-export fs-underline" onClick={() => setExportMode('fame')}>Descargar imagen</button></>}
              </p>
              {leaders.length === 0 ? (
                <p className="hx-note">Nadie tiene {statLabels[stat].toLowerCase()} registrados todavía.</p>
              ) : (
                <ol className="hx-leaders">
                  {leaders.map((p, i) => (
                    <li key={p.key} className={`hx-leader${i === 0 ? ' is-first' : ''}`} style={{ ...teamVars(p.color), '--i': i } as CSSProperties}>
                      <span className="hx-rank fs-num">{i + 1}</span>
                      <span className="hx-dorsal fs-num">{p.number ?? '–'}</span>
                      <span className="hx-who">
                        <b>{p.name}</b>
                        <span>{p.teams.join(' → ')} · {p.seasons} temporada{p.seasons === 1 ? '' : 's'}</span>
                      </span>
                      <span className="hx-total fs-num">{p.totals[stat]}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="hx-section hx-records">
              <SectionHeader
                title="Récords"
                action={user && records.length > 0 && (
                  <button type="button" className="hx-export fs-underline" onClick={() => setExportMode('records')}>Descargar imagen</button>
                )}
              />
              {records.length === 0 && <p className="hx-note">Todavía no hay récords.</p>}
              {records.map(r => (
                <div key={r.key} className="hx-record">
                  <span className="hx-record-label">{r.label}</span>
                  <span className="hx-record-line">
                    <b>{r.who}</b>
                    <span className="hx-record-value fs-num">{r.value}</span>
                  </span>
                  <span className="hx-note">{r.detail}</span>
                </div>
              ))}
            </section>
          </div>
        )}

        {titles.length > 0 && (
          <section className="hx-section">
            <SectionHeader title="Títulos por equipo" eyebrow={[circuit, categories.find(c => c.key === catKey)?.name].filter(Boolean).join(' · ')} />
            <ul className="hx-titles">
              {titles.map(t => (
                <li key={t.key} className="hx-title-row" style={teamVars(t.team.color)}>
                  <b>{t.team.name}</b>
                  <span className="hx-title-track" aria-hidden="true">
                    <span style={{ '--w': t.count / maxTitles } as CSSProperties} />
                  </span>
                  <span className="hx-title-count fs-num" aria-label={`${t.count} título${t.count === 1 ? '' : 's'}`}>{t.count}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {exportMode && league && (
        <RecordsExportPanel
          onClose={() => setExportMode(null)}
          league={league}
          results={list}
          records={records}
          statLabels={statLabels}
          statKeys={statKeys}
          initialMode={exportMode}
          initialStat={stat}
          subtitle={[circuit, categories.find(c => c.key === catKey)?.name].filter(Boolean).join(' · ')}
        />
      )}
    </div>
  )
}

export default History
