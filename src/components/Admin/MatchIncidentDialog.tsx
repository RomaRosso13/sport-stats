import { useEffect, useState } from 'react'

import { getBranchesWithFieldsByLeagueId } from '../../services/branch.service'
import { forfeitMatch, postponeMatch, rescheduleMatch, unpostponeMatch } from '../../services/reschedule.service'
import { POSTPONE_REASONS, POSTPONED, reasonLabel, rescheduleChecks, shortPlayDate } from '../../utils/reschedule'
import type { ReschedMatch } from '../../utils/reschedule'
import { Button, Field, Modal, PillGroup, Segmented } from '../ui'

import './MatchIncidentDialog.css'

// Mejoras · B3 — Un partido: posponer, reprogramar o registrar forfeit
// (maqueta "Admin · Un partido"). Solo para el Admin; el árbitro pospone
// desde Modo cancha.

export type IncidentTab = 'posponer' | 'reprogramar' | 'forfeit'

type Team = { id: number | string; name: string }
export type IncidentMatch = ReschedMatch & {
  local_team: Team
  visit_team: Team
  type?: string | null
  branch_id?: number | string | null
  field_id?: number | string | null
  matchday_id?: number | string | null
  /** "Jornada 5 · Mixto" */
  context?: string
}

type Branch = { id: number | string; name: string; Field?: { id: number | string; name: string }[] }

type Props = {
  match: IncidentMatch
  league: { id: number | string; forfeit_points?: number | null }
  /** Partidos de la temporada (todas las categorías), para revisar choques. */
  seasonMatches: ReschedMatch[]
  initialTab?: IncidentTab
  onClose: () => void
  onDone: (message: string) => void
}

const hhmm = (h?: string | null) => (h || '').slice(0, 5)
const today = () => new Date().toISOString().slice(0, 10)

function MatchIncidentDialog({ match, league, seasonMatches, initialTab = 'posponer', onClose, onDone }: Props) {
  const isPostponed = match.status === POSTPONED
  const [tab, setTab] = useState<IncidentTab>(initialTab)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Posponer
  const [reason, setReason] = useState<string>(match.postponed_reason || 'lluvia')
  const [note, setNote] = useState(match.incident_note || '')

  // Reprogramar
  const [branches, setBranches] = useState<Branch[]>([])
  const [date, setDate] = useState('')
  const [hour, setHour] = useState(hhmm(match.hour) || '20:00')
  const [branchId, setBranchId] = useState(String(match.branch_id ?? ''))
  const [fieldId, setFieldId] = useState(String(match.field_id ?? ''))

  // Forfeit
  const [absent, setAbsent] = useState<'local' | 'visit' | 'both'>('local')
  const [forfeitNote, setForfeitNote] = useState('')
  const isPlayoff = !!match.type && match.type !== 'Regular' && match.type !== 'Scrimmage'
  const points = league.forfeit_points || 6

  useEffect(() => {
    let alive = true
    getBranchesWithFieldsByLeagueId(league.id).then(rows => { if (alive) setBranches(rows || []) }).catch(() => {})
    return () => { alive = false }
  }, [league.id])

  const branch = branches.find(b => String(b.id) === branchId)
  const fields = branch?.Field || []
  const field = fields.find(f => String(f.id) === fieldId)

  // Próximas noches de la temporada (atajos).
  const nights = [...new Set(seasonMatches.map(m => (m.date || '').slice(0, 10)).filter(d => d && d >= today()))]
    .filter(d => d !== (match.date || '').slice(0, 10))
    .sort()
    .slice(0, 3)

  const checks = date && hour
    ? rescheduleChecks(match, { date, hour, fieldId: fieldId || null, fieldName: field?.name }, seasonMatches)
    : []

  async function run(action: () => Promise<unknown>, message: string) {
    try {
      setBusy(true)
      setError('')
      await action()
      onDone(message)
    } catch (err) {
      console.error(err)
      setError((err as Error)?.message || 'No se pudo guardar')
      setBusy(false)
    }
  }

  const vs = `${match.local_team.name} vs ${match.visit_team.name}`
  const absentName = absent === 'local' ? match.local_team.name : absent === 'visit' ? match.visit_team.name : 'Ninguno'
  const winner = absent === 'local' ? match.visit_team.name : absent === 'visit' ? match.local_team.name : null
  const score = absent === 'local' ? `0–${points}` : absent === 'visit' ? `${points}–0` : '0–0'

  return (
    <Modal
      onClose={onClose}
      title={vs}
      eyebrow={[match.context, shortPlayDate(match.date), hhmm(match.hour)].filter(Boolean).join(' · ')}
      className="mid"
      error={error}
      busy={busy}
      footer={<Button variant="ghost" onClick={onClose} disabled={busy}>Cerrar</Button>}
    >
      {isPostponed && (
        <p className="mid-state">Pospuesto · {reasonLabel(match.postponed_reason) || 'sin motivo'}{match.incident_note ? ` · “${match.incident_note}”` : ''}</p>
      )}

      <Segmented<IncidentTab>
        label="Qué pasó"
        block
        options={[
          { value: 'posponer', label: isPostponed ? 'Pospuesto' : 'Posponer' },
          { value: 'reprogramar', label: 'Reprogramar' },
          { value: 'forfeit', label: 'Forfeit' }
        ]}
        value={tab}
        onChange={v => { setTab(v); setError('') }}
      />

      {tab === 'posponer' && (
        <div className="mid-body">
          <div>
            <span className="mid-label">Motivo</span>
            <PillGroup label="Motivo" options={POSTPONE_REASONS.map(r => ({ value: r.value as string, label: r.label }))} value={reason} onChange={setReason} />
          </div>
          <Field as="textarea" label="Nota (pública)" rows={3} maxLength={500} value={note} placeholder="Ej. Cancha encharcada, se reprograma." onChange={e => setNote(e.target.value)} />
          <p className="mid-hint is-warn">No cuenta en la tabla mientras esté pospuesto y aparece en el Panel, en Pendientes por reprogramar.</p>
          <div className="mid-actions">
            {isPostponed && (
              <Button variant="ghost" disabled={busy} onClick={() => run(() => unpostponeMatch(match.id), `${vs} ya no está pospuesto`)}>Quitar pospuesto</Button>
            )}
            <Button disabled={busy} onClick={() => run(() => postponeMatch(match.id, reason, note), `${vs} quedó pospuesto`)}>
              {isPostponed ? 'Guardar cambios' : 'Posponer partido'}
            </Button>
          </div>
        </div>
      )}

      {tab === 'reprogramar' && (
        <div className="mid-body">
          {nights.length > 0 && (
            <div>
              <span className="mid-label">Próximas noches</span>
              <PillGroup label="Próximas noches" options={nights.map(d => ({ value: d, label: shortPlayDate(d) }))} value={date} onChange={setDate} />
            </div>
          )}
          <div className="mid-grid">
            <Field label="Fecha" type="date" value={date} onChange={e => setDate(e.target.value)} />
            <Field label="Hora" type="time" value={hour} onChange={e => setHour(e.target.value)} />
          </div>
          <div className="mid-grid">
            <Field as="select" label="Sede" value={branchId} onChange={e => { setBranchId(e.target.value); setFieldId('') }}>
              <option value="">—</option>
              {branches.map(b => <option key={b.id} value={String(b.id)}>{b.name}</option>)}
            </Field>
            <Field as="select" label="Cancha" value={fieldId} onChange={e => setFieldId(e.target.value)}>
              <option value="">—</option>
              {fields.map(f => <option key={f.id} value={String(f.id)}>{f.name}</option>)}
            </Field>
          </div>
          {checks.length > 0 && (
            <ul className="mid-checks">
              {checks.map((c, i) => (
                <li key={i} className={c.ok ? 'is-ok' : 'is-warn'}><span aria-hidden="true">{c.ok ? '✓' : '!'}</span>{c.text}</li>
              ))}
            </ul>
          )}
          <p className="mid-hint">
            Sigue siendo de su jornada{match.context ? ` (${match.context.split(' · ')[0]})` : ''}. En el sitio dirá
            {' '}<i>Reprogramado · antes {[shortPlayDate(match.original_date || match.date), hhmm(match.original_hour || match.hour)].filter(Boolean).join(', ')}</i>.
          </p>
          <div className="mid-actions">
            <Button
              variant="accent"
              disabled={busy || !date || !hour}
              onClick={() => run(() => rescheduleMatch(match.id, { date, hour, branchId: branchId || null, fieldId: fieldId || null }), `${vs} reprogramado al ${shortPlayDate(date)}, ${hour}`)}
            >
              Reprogramar
            </Button>
          </div>
        </div>
      )}

      {tab === 'forfeit' && (
        <div className="mid-body">
          <div>
            <span className="mid-label">¿Quién no se presentó?</span>
            <PillGroup
              label="¿Quién no se presentó?"
              options={[
                { value: 'local', label: match.local_team.name },
                { value: 'visit', label: match.visit_team.name },
                ...(isPlayoff ? [] : [{ value: 'both' as const, label: 'Ninguno' }])
              ]}
              value={absent}
              onChange={setAbsent}
            />
          </div>
          <div className="mid-result">
            <div>
              <span className="mid-label">Resultado</span>
              <b>{winner ? `${winner} gana por forfeit` : 'Derrota para ambos'}</b>
            </div>
            <span className="mid-score">{score}</span>
          </div>
          <p className="mid-hint">
            {absentName === 'Ninguno' ? 'Ninguno de los dos se presentó: cuenta como derrota para ambos, sin puntos.' : `${absentName} no se presentó.`}
            {' '}Marcador de forfeit de la liga: {points}–0 (se cambia en Configuración). Sin estadísticas individuales.
          </p>
          <Field label="Nota" maxLength={500} value={forfeitNote} placeholder="Ej. No completó el mínimo de jugadores." onChange={e => setForfeitNote(e.target.value)} />
          <div className="mid-actions">
            <Button variant="danger" disabled={busy} onClick={() => run(() => forfeitMatch(match.id, absent, forfeitNote), `Forfeit registrado: ${vs}`)}>
              Registrar forfeit
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

export default MatchIncidentDialog
