import { useState } from 'react'
import type { CSSProperties } from 'react'
import type { ReschedMatch } from '../../utils/reschedule'

import { SectionHeader, Button, Field } from '../ui'
import MatchIncidentDialog from './MatchIncidentDialog'
import { rescheduleMatch } from '../../services/reschedule.service'
import { POSTPONED, reasonLabel, rescheduleChecks, shortPlayDate } from '../../utils/reschedule'
import { useToast } from '../../context/ToastContext'

import './PostponedPanel.css'

// Mejoras · B3 — Panel: partidos pospuestos que aún no tienen nueva fecha
// (maqueta "Pendientes por reprogramar"). Se reprograman uno por uno o
// varios a la misma noche (cada uno conserva su hora y cancha).

type AnyMatch = ReschedMatch & {
  matchday_id?: number | string
  postponed_at?: string | null
  field?: { name?: string | null } | null
  local_team?: { id: number | string; name: string } | null
  visit_team?: { id: number | string; name: string } | null
}

type Props = {
  league: { id: number | string; forfeit_points?: number | null }
  matches: AnyMatch[]
  matchdayById: Map<string, { name?: string; category_id?: number | string }>
  categoryLabel: (categoryId: number | string | undefined) => string
  canEdit: boolean
  onChanged: () => void
}

function daysAgo(iso?: string | null) {
  if (!iso) return ''
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  return days <= 0 ? 'hoy' : days === 1 ? 'hace 1 día' : `hace ${days} días`
}

function PostponedPanel({ league, matches, matchdayById, categoryLabel, canEdit, onChanged }: Props) {
  const toast = useToast()
  const [selected, setSelected] = useState<string[]>([])
  const [single, setSingle] = useState<AnyMatch | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkDate, setBulkDate] = useState('')
  const [busy, setBusy] = useState(false)

  const postponed = matches
    .filter(m => m.status === POSTPONED)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
  if (postponed.length === 0) return null

  const contextOf = (m: AnyMatch) => {
    const md = matchdayById.get(String(m.matchday_id))
    return [md?.name, categoryLabel(md?.category_id)].filter(Boolean).join(' · ')
  }
  const toggle = (id: string) => setSelected(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  const chosen = postponed.filter(m => selected.includes(String(m.id)))

  async function bulkReschedule() {
    if (!bulkDate || !chosen.length) return
    try {
      setBusy(true)
      for (const m of chosen) {
        await rescheduleMatch(m.id, { date: bulkDate, hour: String(m.hour || '20:00').slice(0, 5) })
      }
      toast.success(`${chosen.length} partido${chosen.length === 1 ? '' : 's'} reprogramado${chosen.length === 1 ? '' : 's'} al ${shortPlayDate(bulkDate)}`)
      setSelected([])
      setBulkOpen(false)
      setBulkDate('')
      onChanged()
    } catch (err) {
      console.error(err)
      toast.error((err as Error)?.message || 'No se pudo reprogramar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ppp" aria-label="Pendientes por reprogramar">
      <SectionHeader title="Pendientes por reprogramar" action={<span className="ppp-count">{postponed.length}</span>} />
      <ul className="ppp-list">
        {postponed.map((m, i) => {
          const id = String(m.id)
          return (
            <li key={id} className="ppp-row" style={{ '--i': i } as CSSProperties}>
              {canEdit && (
                <input type="checkbox" className="ppp-check" checked={selected.includes(id)} onChange={() => toggle(id)} aria-label={`Seleccionar ${m.local_team?.name} vs ${m.visit_team?.name}`} />
              )}
              <div className="ppp-text">
                <b>{m.local_team?.name} vs {m.visit_team?.name}</b>
                {m.postponed_reason && <span className="ppp-tag">{reasonLabel(m.postponed_reason)}</span>}
                <span className="ppp-meta">
                  {[contextOf(m), m.date ? `era ${shortPlayDate(m.date)}` : null, daysAgo(m.postponed_at)].filter(Boolean).join(' · ')}
                  {m.incident_note && <> · <i>“{m.incident_note}”</i></>}
                </span>
              </div>
              {canEdit && <Button size="sm" onClick={() => setSingle(m)}>Reprogramar</Button>}
            </li>
          )
        })}
      </ul>

      {canEdit && (
        <div className="ppp-foot">
          {bulkOpen ? (
            <div className="ppp-bulk">
              <Field label={`Nueva fecha para ${chosen.length} partido${chosen.length === 1 ? '' : 's'}`} type="date" value={bulkDate} onChange={e => setBulkDate(e.target.value)} />
              {bulkDate && (
                <ul className="mid-checks">
                  {chosen.flatMap(m => rescheduleChecks(m, { date: bulkDate, hour: String(m.hour || '').slice(0, 5), fieldId: m.field_id, fieldName: m.field?.name || undefined }, matches)
                    .filter(c => !c.ok)
                    .map((c, i) => <li key={`${m.id}-${i}`} className="is-warn"><span aria-hidden="true">!</span>{c.text}</li>))}
                </ul>
              )}
              <p className="mid-hint">Cada partido conserva su hora y cancha.</p>
              <div className="mid-actions">
                <Button variant="ghost" size="sm" onClick={() => setBulkOpen(false)} disabled={busy}>Cancelar</Button>
                <Button size="sm" onClick={bulkReschedule} disabled={busy || !bulkDate || !chosen.length}>{busy ? 'Guardando…' : 'Reprogramar juntos'}</Button>
              </div>
            </div>
          ) : (
            <>
              <span>{chosen.length ? `${chosen.length} seleccionado${chosen.length === 1 ? '' : 's'}` : 'Selecciona varios para mandarlos a la misma noche'}</span>
              <Button variant="ghost" size="sm" disabled={!chosen.length} onClick={() => setBulkOpen(true)}>Reprogramar juntos →</Button>
            </>
          )}
        </div>
      )}

      {single && (
        <MatchIncidentDialog
          match={{ ...single, context: contextOf(single) } as never}
          league={league}
          seasonMatches={matches}
          initialTab="reprogramar"
          onClose={() => setSingle(null)}
          onDone={message => { setSingle(null); toast.success(message); onChanged() }}
        />
      )}
    </section>
  )
}

export default PostponedPanel
