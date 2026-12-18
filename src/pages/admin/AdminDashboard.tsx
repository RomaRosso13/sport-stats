import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import Loader from '../../components/common/Loader'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { ScoreLine } from '../../components/match/ScoreLine'
import { Button, SectionHeader } from '../../components/ui'
import { useCountUp } from '../../hooks/useCountUp'

import { useLeague } from '../../context/LeagueContext'
import { useSeason } from '../../context/SeasonContext'
import { useCategory } from '../../context/CategoryContext'

import { getTeamsByCategoryId } from '../../services/team.service.js'
import { getMatchDaysByCategoryIds } from '../../services/matchday.service'
import { getMatchesByMatchDayIds } from '../../services/match.service'
import { getPlatformSettings } from '../../services/platform_settings.service'
import { getRecentActivity, subscribeActivity } from '../../services/activity.service'
import ActivityFeed from '../../components/Admin/ActivityFeed'
import PostponedPanel from '../../components/Admin/PostponedPanel'
import { useLeagueMembership } from '../../hooks/useLeagueMembership'
import type { ActivityItem } from '../../components/Admin/ActivityFeed'
import { groupMatchdaysByDate } from '../../utils/groupMatchdaysByDate'
import { countResults, jornadaState } from '../../utils/jornadaStatus'

import './AdminDashboard.css'

const MAX_PENDING = 6

function formatLongDate(date: Date) {
  const text = date.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function formatMembershipDate(dateStr) {
  if (!dateStr) return ''
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Cifra grande de la temporada que cuenta al cargar.
function SeasonNumber({ value, total, label, ready, index }) {
  const shown = useCountUp(value, { enabled: ready })
  return (
    <div className="dash-num fs-rise" style={{ '--i': index } as CSSProperties}>
      <span className="dash-num-value">
        {ready ? shown : '–'}
        {total != null && ready && <span className="dash-num-total">/{total}</span>}
      </span>
      <span className="dash-num-label">{label}</span>
    </div>
  )
}

const PlusIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
)

function AdminDashboard() {
  const { league } = useLeague()
  const { season } = useSeason()
  const { categories } = useCategory()
  const { isFullAdmin } = useLeagueMembership()
  const [reloadKey, setReloadKey] = useState(0)

  const [teamsByCategory, setTeamsByCategory] = useState({})
  const [matchdays, setMatchdays] = useState([])
  const [matches, setMatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [releaseNotes, setReleaseNotes] = useState('')
  // Mejoras · B1.2 — Actividad reciente (se refresca sola con cada cambio).
  const [activity, setActivity] = useState<ActivityItem[] | null>(null)
  const [activityError, setActivityError] = useState(false)

  useEffect(() => {
    if (!league?.id) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const load = () => {
      getRecentActivity(league.id, 10)
        .then(rows => { if (alive) { setActivity(rows || []); setActivityError(false) } })
        .catch(() => { if (alive) setActivityError(true) })
    }
    load()
    // Varios cambios seguidos (p. ej. guardar una jornada) = una sola recarga.
    const unsubscribe = subscribeActivity(league.id, () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(load, 800)
    })
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      unsubscribe()
    }
  }, [league?.id])

  useEffect(() => {
    getPlatformSettings()
      .then(settings => setReleaseNotes(settings?.release_notes || ''))
      .catch(err => console.error(err))
  }, [])

  const categoryIdsKey = (categories || []).map(c => c.id).join(',')

  useEffect(() => {
    if (!categories || categories.length === 0) {
      setTeamsByCategory({})
      setMatchdays([])
      setMatches([])
      setLoading(false)
      return
    }

    async function loadDashboard() {
      try {
        setLoading(true)
        const categoryIds = categories.map(c => c.id)
        const [teamLists, matchdayList] = await Promise.all([
          Promise.all(categoryIds.map(id => getTeamsByCategoryId(id))),
          getMatchDaysByCategoryIds(categoryIds)
        ])
        const ids = (matchdayList || []).map(md => md.id)
        const matchList = ids.length ? await getMatchesByMatchDayIds(ids) : []

        const byCategory = {}
        categoryIds.forEach((id, i) => { byCategory[id] = teamLists[i] || [] })
        setTeamsByCategory(byCategory)
        setMatchdays(matchdayList || [])
        setMatches(matchList || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    loadDashboard()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryIdsKey, reloadKey])

  // Jornadas (una por fecha, compartida entre categorías) con sus partidos.
  const jornadas = useMemo(() => {
    const byMatchday = {}
    matches.forEach(m => {
      (byMatchday[m.matchday_id] ||= []).push(m)
    })
    return groupMatchdaysByDate(matchdays).map((j, index) => {
      const list = (Object.values(j.matchdaysByCategory) as { id: number }[]).flatMap(md => byMatchday[md.id] || [])
      return { ...j, number: index + 1, matches: list, state: jornadaState(list, j.date) }
    })
  }, [matchdays, matches])

  // La jornada "actual": la primera que aún tiene partidos sin resultado;
  // si todas están cerradas, la última con partidos.
  const current = jornadas.find(j => j.state === 'EN CURSO' || j.state === 'PROGRAMADA')
    || [...jornadas].reverse().find(j => j.matches.length > 0)
    || null
  const currentCount = current ? countResults(current.matches) : { total: 0, done: 0 }

  const allTeams = Object.values(teamsByCategory).flat() as { Player?: { active?: boolean }[] }[]
  const activePlayers = allTeams.reduce((sum, t) => sum + (t.Player || []).filter(p => p.active).length, 0)
  const closedJornadas = jornadas.filter(j => j.state === 'CERRADA').length

  // Pendientes: lo que el admin tiene que resolver, cada uno con su acción.
  const pending = []
  const membershipDate = league?.membership_valid_until
  const isMembershipExpired = !!membershipDate && membershipDate < new Date().toISOString().slice(0, 10)
  if (isMembershipExpired) {
    pending.push({ t: 'Membresía vencida', s: `Venció el ${formatMembershipDate(membershipDate)}`, cta: 'Ver', tone: 'danger', to: 'admin/configuracion' })
  }
  ;(categories || []).forEach(category => {
    const teams = teamsByCategory[category.id] || []
    if (!loading && teams.length === 0) {
      pending.push({ t: `${category.type} sin equipos`, s: 'La categoría aún no tiene equipos', cta: 'Agregar', tone: 'muted', to: 'admin/equipos' })
    }
    teams.filter(t => !(t.Player || []).some(p => p.active)).forEach(team => {
      pending.push({ t: `${team.name} sin jugadores`, s: `Roster vacío · ${category.type}`, cta: 'Completar', tone: 'warn', to: 'admin/equipos' })
    })
  })
  jornadas.forEach(j => {
    const review = j.matches.filter(m => m.status === 'Por aprobar').length
    const open = j.matches.filter(m => m.status === 'Pendiente').length
    const isPast = j.date && j.date < new Date().toISOString().slice(0, 10)
    if (review > 0) {
      pending.push({ t: `${review} resultado${review === 1 ? '' : 's'} por aprobar`, s: j.name, cta: 'Revisar', tone: 'warn', to: 'admin/editar' })
    }
    if (open > 0 && isPast) {
      pending.push({ t: `${open} partido${open === 1 ? '' : 's'} sin resultado`, s: j.name, cta: 'Capturar', tone: 'accent', to: 'admin/editar' })
    }
  })
  const visiblePending = pending.slice(0, MAX_PENDING)

  const isLoading = !league || !season || loading
  const ready = !isLoading
  const slug = league?.slug
  const pct = currentCount.total ? Math.round((currentCount.done / currentCount.total) * 100) : 0

  const tileLabel = !current
    ? 'SIN JORNADAS'
    : current.state === 'EN CURSO'
      ? `${current.name} en curso`
      : current.state === 'PROGRAMADA'
        ? `Próxima · ${current.name}`
        : `${current.name} cerrada`

  return (
    <div className="app-layout">
      <Loader show={isLoading} label="Cargando..." />
      <main className="admin-dashboard-container">
        <AdminPageHeader
          eyebrow={formatLongDate(new Date())}
          title="Panel"
          actions={<Button variant="accent" to={`/${slug}/admin/crear`} icon={PlusIcon}>Crear jornada</Button>}
        />

        {/* Jornada en curso: bloque oscuro con avance */}
        <section className="dash-tile" aria-label="Jornada actual">
          <div>
            <span className="dash-tile-label">
              <span className={`dash-tile-dot ${current?.state === 'EN CURSO' ? 'fs-live' : ''}`} />
              {tileLabel}
            </span>
            <div className="dash-tile-big">
              <span className="dash-tile-num">
                {currentCount.done}<span className="dash-tile-of">/{currentCount.total}</span>
              </span>
              <span className="dash-tile-caption">partidos con resultado</span>
            </div>
          </div>
          <div className="dash-tile-side">
            <div className="dash-tile-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Avance de la jornada">
              <div className="dash-tile-bar-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="dash-tile-actions">
              <Button variant="light" to={`/${slug}/admin/editar`}>Capturar resultados</Button>
              <Button className="dash-tile-ghost" to={`/${slug}/admin/cancha`}>Modo cancha</Button>
            </div>
          </div>
        </section>

        <div className="adm-split">
          <section className="adm-main">
            <SectionHeader
              title={current ? `Partidos · ${current.name}` : 'Partidos'}
              action={<Link className="fs-underline" to={`/${slug}/admin/editar`}>Capturar</Link>}
            />
            {current?.matches.length ? (
              <div className="dash-lines">
                {current.matches.map((m, i) => (
                  <ScoreLine key={m.id} match={m} size="sm" index={i} to={`/${slug}/admin/editar`} />
                ))}
              </div>
            ) : (
              <p className="dash-empty">{ready ? 'Aún no hay partidos programados.' : 'Cargando…'}</p>
            )}
          </section>

          <section className="adm-side">
            <SectionHeader title="Pendientes" />
            {ready && pending.length === 0 && <p className="dash-empty">Todo al día.</p>}
            {visiblePending.map((p, i) => (
              <Link key={i} to={`/${slug}/${p.to}`} className={`adm-row dash-qa tone-${p.tone}`} style={{ '--i': i } as CSSProperties}>
                <span className="dash-qa-dot" aria-hidden="true" />
                <span className="dash-qa-text"><b>{p.t}</b><span>{p.s}</span></span>
                <span className="dash-qa-cta">{p.cta} →</span>
              </Link>
            ))}
            {pending.length > MAX_PENDING && (
              <p className="dash-more">+{pending.length - MAX_PENDING} pendientes más</p>
            )}
          </section>
        </div>

        {league && (
          <PostponedPanel
            league={league}
            matches={matches}
            matchdayById={new Map(matchdays.map(md => [String(md.id), md]))}
            categoryLabel={id => categories?.find(c => String(c.id) === String(id))?.type || ''}
            canEdit={isFullAdmin}
            onChanged={() => setReloadKey(n => n + 1)}
          />
        )}

        <div className="adm-split">
          <section className="adm-main">
            <SectionHeader title={season?.name || 'Temporada'} />
            <div className="dash-numbers">
              <SeasonNumber value={allTeams.length} total={null} label="equipos" ready={ready} index={0} />
              <SeasonNumber value={activePlayers} total={null} label="jugadores" ready={ready} index={1} />
              <SeasonNumber value={closedJornadas} total={jornadas.length} label="jornadas" ready={ready} index={2} />
              <SeasonNumber value={categories?.length || 0} total={null} label="categorías" ready={ready} index={3} />
            </div>
            {membershipDate && !isMembershipExpired && (
              <p className="dash-membership">Membresía vigente hasta el {formatMembershipDate(membershipDate)}</p>
            )}
          </section>

          <section className="adm-side">
            <SectionHeader
              title="Actividad reciente"
              action={league && activity && activity.length > 0 ? <Link to={`/${league.slug}/admin/actividad`} className="fs-underline dash-more-link">Ver todo</Link> : undefined}
            />
            {activityError ? (
              <p className="dash-empty">La actividad todavía no está disponible.</p>
            ) : activity === null ? (
              <p className="dash-empty">Cargando…</p>
            ) : activity.length === 0 ? (
              <p className="dash-empty">Aquí aparecerá lo que hagan los administradores, referís y coaches: partidos capturados, jornadas, equipos, jugadores y cambios de configuración.</p>
            ) : (
              <ActivityFeed items={activity} leagueSlug={league.slug} />
            )}

            {releaseNotes && (
              <div className="dash-notes-block">
                <SectionHeader as="h3" title="Novedades" />
                <p className="dash-notes">{releaseNotes}</p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

export default AdminDashboard
