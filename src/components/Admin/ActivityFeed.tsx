import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'

import { getInitials } from '../../utils/initials'

import './ActivityFeed.css'

// Mejoras · B1.2 — Lista de actividad ("18:42 · Ana capturó Halcones 21–14 Toros").
export type ActivityItem = {
  id: number
  actor_user_id: number | null
  actor_name: string | null
  action: string
  entity: string
  summary: string
  link: string | null
  count: number
  updated_at: string
}

const pad = (n: number) => String(n).padStart(2, '0')

function clock(iso: string) {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function activityTime(iso: string, now = new Date()) {
  const d = new Date(iso)
  const mins = Math.round((now.getTime() - d.getTime()) / 60000)
  if (mins < 1) return 'ahora'
  if (mins < 60) return `hace ${mins} min`
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (sameDay(d, now)) return hm
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(d, yesterday)) return `ayer ${hm}`
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
}

function activityDay(iso: string, now = new Date()) {
  const d = new Date(iso)
  if (sameDay(d, now)) return 'Hoy'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(d, yesterday)) return 'Ayer'
  const text = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const TONE: Record<string, string> = {
  match: 'var(--accent)',
  matchday: 'var(--accent)',
  team: 'var(--ink)',
  player: 'var(--ink)',
  member: 'var(--warn)',
  season: 'var(--warn)',
  league: 'var(--muted)',
  document: 'var(--muted)',
  hero: 'var(--muted)'
}

type Props = {
  items: ActivityItem[]
  leagueSlug: string
  /** Con encabezados por día (página completa). */
  grouped?: boolean
}

function ActivityFeed({ items, leagueSlug, grouped = false }: Props) {
  const now = new Date()

  return (
    <ol className={`act-list ${grouped ? 'is-grouped' : ''}`}>
      {items.map((item, i) => {
        const day = activityDay(item.updated_at, now)
        const showDay = grouped && (i === 0 || activityDay(items[i - 1].updated_at, now) !== day)
        const who = item.actor_name || 'Alguien'
        const text = (
          <>
            <b>{who}</b> {item.summary}
          </>
        )
        return (
          <li key={item.id} className="act-item fs-rise" style={{ '--i': Math.min(i, 10) } as CSSProperties}>
            {showDay && <span className="act-day">{day}</span>}
            <div className="act-row">
              <span className="act-time">{grouped ? clock(item.updated_at) : activityTime(item.updated_at, now)}</span>
              <span className={`act-avatar ${item.actor_user_id ? '' : 'is-system'}`} style={{ '--tone': TONE[item.entity] || 'var(--ink)' } as CSSProperties} aria-hidden="true">
                {item.actor_user_id ? getInitials(who) : '⚙'}
              </span>
              {item.link ? (
                <Link className="act-text" to={`/${leagueSlug}${item.link}`}>{text}</Link>
              ) : (
                <span className="act-text">{text}</span>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export default ActivityFeed
