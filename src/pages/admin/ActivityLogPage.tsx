import { useEffect, useState } from 'react'

import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import ActivityFeed from '../../components/Admin/ActivityFeed'
import type { ActivityItem } from '../../components/Admin/ActivityFeed'
import { Button, Field } from '../../components/ui'

import { useLeague } from '../../context/LeagueContext'
import { getActivityPage } from '../../services/activity.service'
import { getLeagueMembers } from '../../services/league_user.service'

import './ActivityLogPage.css'

// Mejoras · B1.2 — Historial completo de actividad de la liga (6 meses).

const PAGE = 40

const TYPES: { value: string; label: string; entities: string[] }[] = [
  { value: '', label: 'Todo', entities: [] },
  { value: 'match', label: 'Partidos', entities: ['match'] },
  { value: 'matchday', label: 'Jornadas', entities: ['matchday'] },
  { value: 'team', label: 'Equipos', entities: ['team'] },
  { value: 'player', label: 'Jugadores', entities: ['player'] },
  { value: 'member', label: 'Personas', entities: ['member'] },
  { value: 'season', label: 'Temporadas', entities: ['season'] },
  { value: 'config', label: 'Configuración', entities: ['league', 'document', 'hero'] }
]

type Filters = { actorId: string; type: string; from: string; to: string }
const EMPTY: Filters = { actorId: '', type: '', from: '', to: '' }

function ActivityLogPage() {
  const { league } = useLeague()
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [items, setItems] = useState<ActivityItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [hasMore, setHasMore] = useState(false)
  const [members, setMembers] = useState<{ id: number; name: string }[]>([])

  useEffect(() => {
    if (!league?.id) return
    getLeagueMembers(league.id)
      .then(rows => setMembers(
        (rows || [])
          .filter(m => m.user?.id)
          .map(m => ({ id: m.user.id, name: m.user.name || m.user.email }))
          .sort((a, b) => a.name.localeCompare(b.name))
      ))
      .catch(err => console.error(err))
  }, [league?.id])

  function query(before: string | null) {
    const type = TYPES.find(t => t.value === filters.type)
    return getActivityPage(league.id, {
      before,
      actorId: filters.actorId || null,
      entity: type?.entities.length ? type.entities : null,
      from: filters.from || null,
      to: filters.to || null,
      limit: PAGE
    })
  }

  useEffect(() => {
    if (!league?.id) return
    let alive = true
    query(null)
      .then(rows => {
        if (!alive) return
        setItems(rows || [])
        setHasMore((rows || []).length === PAGE)
        setError('')
      })
      .catch(err => { if (alive) setError(err.message || 'No se pudo cargar la actividad') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league?.id, filters.actorId, filters.type, filters.from, filters.to])

  async function loadMore() {
    const last = items[items.length - 1]
    if (!last) return
    try {
      setLoading(true)
      const rows = await query(last.updated_at)
      setItems(prev => [...prev, ...(rows || [])])
      setHasMore((rows || []).length === PAGE)
    } catch (err) {
      setError(err.message || 'No se pudo cargar la actividad')
    } finally {
      setLoading(false)
    }
  }

  const set = (patch: Partial<Filters>) => {
    setLoading(true)
    setFilters(f => ({ ...f, ...patch }))
  }
  const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY)

  return (
    <div className="app-layout">
      <main className="activity-page">
        <AdminPageHeader showSeason={false} eyebrow={league?.name} title="Actividad" />
        <p className="activity-intro">Todo lo que se ha hecho en la liga en los últimos 6 meses: quién y cuándo.</p>

        <div className="activity-filters">
          <Field as="select" label="Persona" value={filters.actorId} onChange={e => set({ actorId: (e.target as HTMLSelectElement).value })}>
            <option value="">Todas</option>
            {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            <option value="system">Sistema</option>
          </Field>
          <Field as="select" label="Tipo" value={filters.type} onChange={e => set({ type: (e.target as HTMLSelectElement).value })}>
            {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Field>
          <Field label="Desde" type="date" value={filters.from} onChange={e => set({ from: (e.target as HTMLInputElement).value })} />
          <Field label="Hasta" type="date" value={filters.to} onChange={e => set({ to: (e.target as HTMLInputElement).value })} />
          {filtered && <Button variant="ghost" size="sm" onClick={() => set(EMPTY)}>Quitar filtros</Button>}
        </div>

        {error && <p className="modal-error">{error}</p>}

        {!error && !loading && items.length === 0 && (
          <p className="activity-empty">{filtered ? 'No hay movimientos con estos filtros.' : 'Todavía no hay movimientos registrados.'}</p>
        )}

        {items.length > 0 && <ActivityFeed items={items} leagueSlug={league.slug} grouped />}

        {hasMore && (
          <div className="activity-more">
            <Button variant="ghost" disabled={loading} onClick={loadMore}>{loading ? 'Cargando…' : 'Cargar más'}</Button>
          </div>
        )}
      </main>
    </div>
  )
}

export default ActivityLogPage
