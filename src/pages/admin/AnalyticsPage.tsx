import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'

import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import BarChart from '../../components/Admin/BarChart'
import type { Bar } from '../../components/Admin/BarChart'
import { Button, Segmented } from '../../components/ui'
import { useLeague } from '../../context/LeagueContext'
import { useSeason } from '../../context/SeasonContext'
import { useLeagueMembership } from '../../hooks/useLeagueMembership'
import { useToast } from '../../context/ToastContext'
import { getFeatureAnalytics, getLeagueAnalytics, getLiveDayAnalytics, getPlatformAnalytics } from '../../services/analytics.service'
import { getMatchById } from '../../services/match.service'
import { DEVICE_LABEL, FEATURES, PAGE_LABEL, ROLE_TRACK_LABEL, SOURCE_LABEL, percentChange } from '../../utils/analytics'
import { downloadStatsCard } from '../../utils/analyticsCard'

import './AnalyticsPage.css'

// Mejoras · E3 — Analítica (maqueta "Analítica"): resumen de la liga,
// días de jornada, uso de funciones y, para SuperAdmin, toda la plataforma.

type Period = '7 días' | '30 días' | 'Temporada'
type Tab = 'resumen' | 'jornada' | 'equipo' | 'plataforma'

type Summary = {
  views: number; visitors: number; prev_views: number; prev_visitors: number
  by_day: { day: string; views: number; visitors: number }[]
  pages: { page: string; views: number }[]
  sources: { source: string; visitors: number }[]
  devices: { device: string; visitors: number }[]
  teams: { id: number; name: string; color: string | null; views: number }[]
  players: { id: number; name: string; number: number | null; team: string | null; views: number }[]
  live_peak: { people: number; at: string } | null
}
type LiveDay = {
  views: number; visitors: number; avg_live_minutes: number | null
  slots: { slot: string; people: number }[]
  matches: { id: number; live_peak: number; views: number }[]
}
type Features = {
  features: { feature: string; uses: number; roles: string[]; last: string }[]
  people: { role: string; people: number }[]
}
type Platform = {
  by_week: { week: string; views: number }[]
  leagues: { id: number; name: string; slug: string; views: number; visitors: number; prev_views: number; staff: number; weeks: number[]; last_capture: string | null }[]
}

const fmt = (n: number | null | undefined) => (n ?? 0).toLocaleString('es-MX')
const DAY = 86400000
const localISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', opts)

function rangeFor(period: Period, seasonStart: string | null | undefined, now: number) {
  const to = new Date(now)
  if (period === '7 días') return { from: new Date(to.getTime() - 7 * DAY), to }
  if (period === '30 días') return { from: new Date(to.getTime() - 30 * DAY), to }
  const start = seasonStart ? new Date(seasonStart) : new Date(to.getTime() - 365 * DAY)
  const floor = new Date(to.getTime() - 395 * DAY)
  return { from: start < floor ? floor : start, to }
}

function relative(iso: string | null, now: number) {
  if (!iso) return 'nunca'
  const days = Math.floor((now - new Date(iso).getTime()) / DAY)
  if (days <= 0) return 'hoy'
  if (days === 1) return 'ayer'
  return `hace ${days} días`
}

function Kpi({ label, value, sub, change }: { label: string; value: string; sub?: string; change?: number | null }) {
  return (
    <div className="an-kpi">
      <span className="an-lbl">{label}</span>
      <b>{value}</b>
      {sub && <span className="an-sub">{sub}</span>}
      {change != null && (
        <span className={`an-change ${change >= 0 ? 'is-up' : 'is-down'}`}>
          {change >= 0 ? '▲' : '▼'} {Math.abs(change)}% vs. el periodo anterior
        </span>
      )}
    </div>
  )
}

function HBars({ rows, label }: { rows: { name: string; value: number; text: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map(r => r.value))
  if (!rows.length) return <p className="an-empty">Sin datos todavía.</p>
  return (
    <ul className="an-hbars" aria-label={label}>
      {rows.map(r => (
        <li key={r.name}>
          <span>{r.name}</span>
          <span className="an-hbar" aria-hidden="true"><span style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <b>{r.text}</b>
        </li>
      ))}
    </ul>
  )
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="an-muted">—</span>
  const w = 120, h = 28, max = Math.max(...values), min = Math.min(...values)
  const pts = values.map((v, i) => [2 + (i * (w - 4)) / (values.length - 1), h - 3 - ((v - min) / (max - min || 1)) * (h - 6)])
  const last = pts[pts.length - 1]
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="an-spark">
      <polyline points={pts.map(p => p.join(',')).join(' ')} />
      <circle cx={last[0]} cy={last[1]} r="3" />
    </svg>
  )
}

function AnalyticsPage() {
  const { league } = useLeague()
  const { season } = useSeason()
  const { isSuperAdmin } = useLeagueMembership()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('resumen')
  const [period, setPeriod] = useState<Period>('30 días')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [features, setFeatures] = useState<Features | null>(null)
  const [platform, setPlatform] = useState<Platform | null>(null)
  const [liveDay, setLiveDay] = useState<string>('')
  const [live, setLive] = useState<LiveDay | null>(null)
  const [matchNames, setMatchNames] = useState<Record<number, { name: string; hour: string }>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // La hora de referencia se fija al cargar (no se lee durante el render).
  const [now, setNow] = useState(() => Date.now())

  const leagueId = league?.id
  const seasonStart = season?.created_at || null

  useEffect(() => {
    if (!leagueId) return
    let alive = true
    async function load() {
      const stamp = Date.now()
      const { from, to } = rangeFor(period, seasonStart, stamp)
      setLoading(true)
      setError('')
      const tasks: Promise<unknown>[] = [
        getLeagueAnalytics(leagueId, from, to).then(d => alive && setSummary(d as Summary)),
        getFeatureAnalytics(leagueId, from, to).then(d => alive && setFeatures(d as Features))
      ]
      if (isSuperAdmin) tasks.push(getPlatformAnalytics(from, to).then(d => alive && setPlatform(d as Platform)))
      try {
        await Promise.all(tasks)
      } catch (err) {
        console.error(err)
        if (alive) setError((err as Error).message || 'No se pudo cargar la analítica')
      } finally {
        if (alive) { setNow(stamp); setLoading(false) }
      }
    }
    load()
    return () => { alive = false }
  }, [leagueId, period, seasonStart, isSuperAdmin])

  // Días con más visitas del periodo, para elegir la jornada.
  const topDays = [...(summary?.by_day || [])].sort((a, b) => b.views - a.views).slice(0, 6).sort((a, b) => b.day.localeCompare(a.day))
  const selectedDay = liveDay && topDays.some(d => d.day === liveDay) ? liveDay : topDays.slice().sort((a, b) => b.views - a.views)[0]?.day || ''

  useEffect(() => {
    if (!leagueId || !selectedDay || tab !== 'jornada') return
    let alive = true
    getLiveDayAnalytics(leagueId, selectedDay)
      .then(async d => {
        if (!alive) return
        const day = d as LiveDay
        setLive(day)
        const ids = day.matches.map(m => m.id).filter(Boolean)
        const found = await Promise.all(ids.map(id => getMatchById(id).catch(() => null)))
        if (!alive) return
        const names: Record<number, { name: string; hour: string }> = {}
        found.forEach(m => { if (m) names[m.id] = { name: `${m.local_team?.name || '?'} vs ${m.visit_team?.name || '?'}`, hour: String(m.hour || '').slice(0, 5) } })
        setMatchNames(names)
      })
      .catch(err => { console.error(err); if (alive) setError(err.message) })
    return () => { alive = false }
  }, [leagueId, selectedDay, tab])

  const tabs: { value: Tab; label: string }[] = [
    { value: 'resumen', label: 'Resumen' },
    { value: 'jornada', label: 'Días de jornada' },
    { value: 'equipo', label: 'Uso de funciones' },
    ...(isSuperAdmin ? [{ value: 'plataforma' as Tab, label: 'Toda la plataforma' }] : [])
  ]

  // ---------- Resumen ----------
  const { from } = rangeFor(period, seasonStart, now)
  const byDay = new Map((summary?.by_day || []).map(d => [d.day, d]))
  const days: Bar[] = []
  const totalDays = Math.min(400, Math.ceil((now - from.getTime()) / DAY))
  const every = Math.max(1, Math.ceil(totalDays / 10))
  for (let i = totalDays - 1; i >= 0; i--) {
    const iso = localISO(new Date(now - i * DAY))
    const d = byDay.get(iso)
    const idx = totalDays - 1 - i
    days.push({ key: iso, axis: idx % every === 0 ? dayLabel(iso, { day: 'numeric', month: 'short' }) : '', label: dayLabel(iso), value: d?.views || 0, detail: d ? `${fmt(d.visitors)} aficionados` : undefined })
  }
  const deviceTotal = (summary?.devices || []).reduce((s, d) => s + d.visitors, 0)
  const mobile = deviceTotal ? Math.round((((summary?.devices || []).find(d => d.device === 'celular')?.visitors || 0) / deviceTotal) * 100) : null
  const sourceTotal = (summary?.sources || []).reduce((s, d) => s + d.visitors, 0)
  const peak = summary?.live_peak

  async function downloadCard() {
    try {
      await downloadStatsCard({
        leagueName: league?.name || 'Mi liga',
        periodLabel: period === 'Temporada' ? 'Esta temporada' : `Últimos ${period}`,
        views: summary?.views || 0,
        visitors: summary?.visitors || 0,
        mobileShare: mobile,
        accent: league?.primary_color
      })
    } catch (err) {
      console.error(err)
      toast.error('No se pudo generar la imagen')
    }
  }

  const resumen = summary && (
    <>
      <div className="an-kpis">
        <Kpi label="Visitas" value={fmt(summary.views)} sub={period === 'Temporada' ? 'Esta temporada' : `Últimos ${period}`} change={percentChange(summary.views, summary.prev_views)} />
        <Kpi label="Aficionados" value={fmt(summary.visitors)} sub="Personas distintas" change={percentChange(summary.visitors, summary.prev_visitors)} />
        <Kpi label="Pico en vivo" value={peak ? fmt(peak.people) : '—'} sub={peak ? `Personas a la vez · ${new Date(peak.at).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Aún no hay partidos en vivo medidos'} />
        <Kpi label="Desde celular" value={mobile != null ? `${mobile}%` : '—'} sub="De los aficionados" />
      </div>

      <section className="an-card">
        <div className="an-card-head"><h2>Visitas por día</h2><span>Pasa el mouse por una barra para ver el detalle</span></div>
        <BarChart data={days} label="Visitas por día" unit="visitas" />
      </section>

      <div className="an-grid2">
        <section className="an-card">
          <h2>Lo más visto</h2>
          {summary.pages.length ? (
            <table className="an-t">
              <thead><tr><th scope="col" style={{ width: '46%' }}>Página</th><th scope="col" style={{ width: '18%', textAlign: 'right' }}>Visitas</th><th scope="col" style={{ width: '36%' }}><span className="fs-sr-only">Proporción</span></th></tr></thead>
              <tbody>
                {summary.pages.slice(0, 7).map(p => (
                  <tr key={p.page}>
                    <th scope="row">{PAGE_LABEL[p.page] || p.page}</th>
                    <td style={{ textAlign: 'right' }}>{fmt(p.views)}</td>
                    <td><span className="an-inline-bar" style={{ width: `${(p.views / summary.pages[0].views) * 100}%` }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="an-empty">Sin datos todavía.</p>}
        </section>
        <section className="an-card">
          <h2>Desde dónde llegan</h2>
          <HBars label="Visitas por fuente" rows={(summary.sources || []).map(s => ({ name: SOURCE_LABEL[s.source] || s.source, value: s.visitors, text: `${sourceTotal ? Math.round((s.visitors / sourceTotal) * 100) : 0}%` }))} />
          {deviceTotal > 0 && (
            <p className="an-note">
              “Directo” es quien escribe la dirección o la tiene guardada.{' '}
              {summary.devices.map(d => `${DEVICE_LABEL[d.device] || d.device} ${Math.round((d.visitors / deviceTotal) * 100)}%`).join(' · ')}.
            </p>
          )}
        </section>
      </div>

      <div className="an-grid2">
        <section className="an-card">
          <h2>Equipos más buscados</h2>
          {summary.teams.length ? (
            <ol className="an-top">
              {summary.teams.map((t, i) => (
                <li key={t.id}><span className="an-rank">{i + 1}</span><span className="an-dot" style={{ background: t.color || 'var(--control-border)' } as CSSProperties} /><span className="an-name">{t.name}</span><b>{fmt(t.views)}</b></li>
              ))}
            </ol>
          ) : <p className="an-empty">Sin datos todavía.</p>}
        </section>
        <section className="an-card">
          <h2>Jugadores más vistos</h2>
          {summary.players.length ? (
            <ol className="an-top">
              {summary.players.map((p, i) => (
                <li key={p.id}><span className="an-rank">{i + 1}</span><span className="an-name">{p.name}<small>{[p.team, p.number != null ? `#${p.number}` : null].filter(Boolean).join(' · ')}</small></span><b>{fmt(p.views)}</b></li>
              ))}
            </ol>
          ) : <p className="an-empty">Sin datos todavía.</p>}
        </section>
      </div>

      <section className="an-sponsor">
        <div>
          <span className="an-lbl">Para tus patrocinadores</span>
          <b>{fmt(summary.views)} visitas y {fmt(summary.visitors)} aficionados {period === 'Temporada' ? 'esta temporada' : `en ${period}`}</b>
          <span>Descarga una imagen con estos números para enseñársela a tus patrocinadores.</span>
        </div>
        <Button variant="ghost" className="an-sponsor-btn" onClick={downloadCard} disabled={!summary.views}>Descargar imagen</Button>
      </section>
    </>
  )

  // ---------- Días de jornada ----------
  const slotBars: Bar[] = (() => {
    const slots = live?.slots || []
    if (!slots.length) return []
    const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
    const map = new Map(slots.map(s => [toMin(s.slot), s.people]))
    const first = Math.min(...map.keys()), last = Math.max(...map.keys())
    const out: Bar[] = []
    for (let m = first; m <= last; m += 15) {
      const label = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
      out.push({ key: String(m), axis: m % 60 === 0 ? label : '', label, value: map.get(m) || 0 })
    }
    return out
  })()
  const livePeak = Math.max(0, ...(live?.slots || []).map(s => s.people))
  const livePeakAt = (live?.slots || []).find(s => s.people === livePeak)?.slot
  const avgViews = summary && summary.by_day.length ? summary.views / Math.max(1, days.length) : 0
  const dayViews = topDays.find(d => d.day === selectedDay)?.views || live?.views || 0

  const jornada = (
    <>
      {topDays.length > 0 ? (
        <div className="an-days" role="group" aria-label="Elegir día">
          <span className="an-lbl">Días con más visitas</span>
          <div>
            {topDays.map(d => (
              <button key={d.day} type="button" aria-pressed={d.day === selectedDay} onClick={() => setLiveDay(d.day)}>{dayLabel(d.day)}</button>
            ))}
          </div>
        </div>
      ) : <p className="an-empty">Todavía no hay días con visitas en este periodo.</p>}
      {selectedDay && live && (
        <>
          <div className="an-kpis">
            <Kpi label="Pico en vivo" value={livePeak ? fmt(livePeak) : '—'} sub={livePeak ? `Personas a la vez · ${livePeakAt}` : 'Nadie siguió un partido en vivo ese día'} />
            <Kpi label="Visitas del día" value={fmt(dayViews)} sub={avgViews ? `${(dayViews / avgViews).toFixed(1)} veces un día normal` : undefined} />
            <Kpi label="Tiempo en vivo" value={live.avg_live_minutes ? `${live.avg_live_minutes} min` : '—'} sub="Promedio por persona" />
          </div>
          <section className="an-card">
            <div className="an-card-head"><h2>Personas viendo a la vez</h2><span>Cada 15 minutos · {dayLabel(selectedDay, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
            {slotBars.length ? <BarChart data={slotBars} label="Personas viendo en vivo cada 15 minutos" unit="personas" /> : <p className="an-empty">Ese día nadie siguió un partido en vivo.</p>}
          </section>
          <section className="an-card">
            <h2>Partidos del día</h2>
            {live.matches.length ? (
              <table className="an-t">
                <thead><tr><th scope="col" style={{ width: '12%' }}>Hora</th><th scope="col" style={{ width: '52%' }}>Partido</th><th scope="col" style={{ width: '18%', textAlign: 'right' }}>Pico en vivo</th><th scope="col" style={{ width: '18%', textAlign: 'right' }}>Visitas</th></tr></thead>
                <tbody>
                  {[...live.matches].sort((a, b) => (matchNames[a.id]?.hour || '').localeCompare(matchNames[b.id]?.hour || '')).map(m => (
                    <tr key={m.id}>
                      <td className="an-muted">{matchNames[m.id]?.hour || '—'}</td>
                      <th scope="row">{matchNames[m.id]?.name || `Partido ${m.id}`}</th>
                      <td style={{ textAlign: 'right' }}><b>{m.live_peak ? fmt(m.live_peak) : '—'}</b></td>
                      <td style={{ textAlign: 'right' }}>{fmt(m.views)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="an-empty">Nadie abrió la ficha de un partido ese día.</p>}
          </section>
        </>
      )}
    </>
  )

  // ---------- Uso de funciones ----------
  const used = new Map((features?.features || []).map(f => [f.feature, f]))
  const featureRows = FEATURES.map(f => ({ ...f, data: used.get(f.key) })).sort((a, b) => (b.data?.uses || 0) - (a.data?.uses || 0))
  const maxUses = Math.max(1, ...featureRows.map(f => f.data?.uses || 0))
  const people = new Map((features?.people || []).map(p => [p.role, p.people]))
  const equipo = features && (
    <>
      <div className="an-kpis">
        <Kpi label="Admins" value={fmt((people.get('admin') || 0) + (people.get('superadmin') || 0))} sub="Entraron en el periodo" />
        <Kpi label="Árbitros" value={fmt(people.get('referee'))} sub="Entraron en el periodo" />
        <Kpi label="Coaches" value={fmt(people.get('coach'))} sub="Entraron en el periodo" />
        <Kpi label="Fotógrafos" value={fmt(people.get('photographer'))} sub="Entraron en el periodo" />
      </div>
      <section className="an-card">
        <div className="an-card-head"><h2>Qué usan y qué no</h2><span>Cada uso cuenta una vez cada 10 minutos por persona; no se guarda qué escribieron.</span></div>
        <div className="an-scroll">
          <table className="an-t an-t--wide">
            <thead><tr><th scope="col" style={{ width: '28%' }}>Función</th><th scope="col" style={{ width: '24%' }}>Quién la usa</th><th scope="col" style={{ width: '10%', textAlign: 'right' }}>Usos</th><th scope="col" style={{ width: '24%' }}><span className="fs-sr-only">Proporción</span></th><th scope="col" style={{ width: '14%' }}>Última vez</th></tr></thead>
            <tbody>
              {featureRows.map(f => (
                <tr key={f.key}>
                  <th scope="row">{f.label}</th>
                  <td>{f.data?.roles?.length ? <span className="an-chips">{f.data.roles.map(r => <span key={r} className="an-chip">{ROLE_TRACK_LABEL[r] || r}</span>)}</span> : <span className="an-muted">—</span>}</td>
                  <td style={{ textAlign: 'right' }}><b>{fmt(f.data?.uses)}</b></td>
                  <td>
                    {f.data?.uses
                      ? <span className="an-inline-bar" style={{ width: `${Math.max(1, (f.data.uses / maxUses) * 100)}%` }} />
                      : <span className="an-unused"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>Nadie lo usó</span>}
                  </td>
                  <td className="an-muted">{relative(f.data?.last || null, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )

  // ---------- Toda la plataforma ----------
  const weekBars: Bar[] = (platform?.by_week || []).map((w, i, all) => ({
    key: w.week,
    axis: i % 3 === 0 || i === all.length - 1 ? dayLabel(w.week, { day: 'numeric', month: 'short' }) : '',
    label: `Semana del ${dayLabel(w.week, { day: 'numeric', month: 'long' })}`,
    value: w.views
  }))
  const leagues = platform?.leagues || []
  const active = leagues.filter(l => l.views > 0 || l.staff > 0).length
  const plataforma = platform && (
    <>
      <div className="an-kpis">
        <Kpi label="Ligas activas" value={`${active} de ${leagues.length}`} sub="Con visitas o uso del equipo" />
        <Kpi label="Visitas" value={fmt(leagues.reduce((s, l) => s + l.views, 0))} sub="Todas las ligas" change={percentChange(leagues.reduce((s, l) => s + l.views, 0), leagues.reduce((s, l) => s + l.prev_views, 0))} />
        <Kpi label="Aficionados" value={fmt(leagues.reduce((s, l) => s + l.visitors, 0))} sub="Suma por liga" />
        <Kpi label="Equipo de trabajo" value={fmt(leagues.reduce((s, l) => s + l.staff, 0))} sub="Admins, árbitros y coaches que entraron" />
      </div>
      <section className="an-card">
        <h2>Visitas por semana</h2>
        <BarChart data={weekBars} label="Visitas por semana en toda la plataforma" unit="visitas" height={180} />
      </section>
      <section className="an-card">
        <h2>Ligas</h2>
        <div className="an-scroll">
          <table className="an-t an-t--wide">
            <thead><tr><th scope="col" style={{ width: '25%' }}>Liga</th><th scope="col" style={{ width: '11%', textAlign: 'right' }}>Visitas</th><th scope="col" style={{ width: '10%', textAlign: 'right' }}>Cambio</th><th scope="col" style={{ width: '14%' }}>12 semanas</th><th scope="col" style={{ width: '11%', textAlign: 'right' }}>Aficionados</th><th scope="col" style={{ width: '9%', textAlign: 'right' }}>Equipo</th><th scope="col" style={{ width: '20%' }}>Última captura</th></tr></thead>
            <tbody>
              {leagues.map(l => {
                const ch = percentChange(l.views, l.prev_views)
                const stale = !l.last_capture || now - new Date(l.last_capture).getTime() > 14 * DAY
                return (
                  <tr key={l.id}>
                    <th scope="row"><a href={`/${l.slug}/admin/analitica`}>{l.name}</a></th>
                    <td style={{ textAlign: 'right' }}><b>{fmt(l.views)}</b></td>
                    <td style={{ textAlign: 'right' }}>{ch == null ? <span className="an-muted">—</span> : <span className={`an-change ${ch >= 0 ? 'is-up' : 'is-down'}`}>{ch >= 0 ? '▲' : '▼'} {Math.abs(ch)}%</span>}</td>
                    <td><Spark values={l.weeks || []} /></td>
                    <td style={{ textAlign: 'right' }}>{fmt(l.visitors)}</td>
                    <td style={{ textAlign: 'right' }}>{fmt(l.staff)}</td>
                    <td>{stale
                      ? <span className="an-unused"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>{l.last_capture ? `Sin capturas ${relative(l.last_capture, now)}` : 'Sin capturas medidas'}</span>
                      : <span className="an-muted">{relative(l.last_capture, now)}</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )

  return (
    <div className="app-layout">
      <main className="an-page">
        <AdminPageHeader
          showSeason={false}
          eyebrow={league?.name}
          title="Analítica"
          actions={<Segmented options={['7 días', '30 días', 'Temporada'] as const} value={period} onChange={setPeriod} label="Periodo" />}
        />
        <div className="an-tabs">
          <Segmented options={tabs} value={tab} onChange={setTab} label="Sección de analítica" />
        </div>
        {error && <p className="modal-error" role="alert">{error}</p>}
        {loading && !summary ? (
          <p className="an-empty" role="status">Cargando analítica…</p>
        ) : (
          <div className={`an-body ${loading ? 'is-loading' : ''}`}>
            {tab === 'resumen' && resumen}
            {tab === 'jornada' && jornada}
            {tab === 'equipo' && equipo}
            {tab === 'plataforma' && plataforma}
          </div>
        )}
        <p className="an-privacy">Sin cookies ni servicios de terceros: se cuenta con un número al azar por navegador, que no identifica a nadie. Las visitas del equipo de la liga no se suman a las de aficionados.</p>
      </main>
    </div>
  )
}

export default AnalyticsPage
