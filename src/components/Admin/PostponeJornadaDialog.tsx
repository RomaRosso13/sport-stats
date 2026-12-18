import { useState } from 'react'

import { postponeMatch, shiftMatchdays } from '../../services/reschedule.service'
import { POSTPONE_REASONS, addDays, daysBetween, shiftPlan, shortPlayDate } from '../../utils/reschedule'
import { Button, Field, Modal, PillGroup } from '../ui'

import './MatchIncidentDialog.css'

// Mejoras · B3 — Posponer una jornada completa (maqueta "Posponer jornada"):
//  - Solo esta jornada: sus partidos sin resultado quedan "Pospuesto".
//  - Recorrer el calendario: esta jornada y las siguientes se mueven
//    (1 o 2 semanas o a una fecha), saltando fechas; los partidos con
//    resultado no se mueven.

type Jornada = { id: string; name: string; date?: string | null; matchdaysByCategory: Record<string, { id: number }> }
type MatchRow = { id: number; status?: string | null; date?: string | null }

type Props = {
  jornada: Jornada
  jornadas: Jornada[]
  matchesOf: (j: Jornada) => MatchRow[]
  onClose: () => void
  onDone: (message: string) => void
}

type Move = '1' | '2' | 'fecha'

function PostponeJornadaDialog({ jornada, jornadas, matchesOf, onClose, onDone }: Props) {
  const [mode, setMode] = useState<'solo' | 'recorrer'>('recorrer')
  const [reason, setReason] = useState<string>('lluvia')
  const [move, setMove] = useState<Move>('1')
  const [toDate, setToDate] = useState('')
  const [skip, setSkip] = useState<string[]>([])
  const [skipDraft, setSkipDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')

  const own = matchesOf(jornada)
  const pending = own.filter(m => m.status === 'Pendiente')
  const withResult = own.filter(m => m.status === 'Terminado' || m.status === 'Por aprobar').length

  const plan = mode === 'recorrer'
    ? shiftPlan(
        jornadas.map(j => ({ key: j.id, date: j.date ? j.date.slice(0, 10) : null })),
        jornada.id,
        move === 'fecha' ? { toDate: toDate || '0000-00-00' } : { weeks: Number(move) },
        skip
      )
    : []
  const byId = new Map(jornadas.map(j => [j.id, j]))
  const delta = plan.length ? daysBetween(plan[0].from, plan[0].to) : 0
  const lockedLater = plan.slice(1).reduce((n, s) => n + matchesOf(byId.get(s.key) as Jornada).filter(m => m.status === 'Terminado' || m.status === 'Por aprobar').length, 0)

  function addSkip() {
    if (!skipDraft || skip.includes(skipDraft)) return
    setSkip(prev => [...prev, skipDraft].sort())
    setSkipDraft('')
  }

  async function submit() {
    try {
      setBusy(true)
      setError('')
      if (mode === 'solo') {
        for (let i = 0; i < pending.length; i++) {
          setProgress(`${i + 1} de ${pending.length}`)
          await postponeMatch(pending[i].id, reason)
        }
        onDone(`${jornada.name}: ${pending.length} partido${pending.length === 1 ? '' : 's'} pospuesto${pending.length === 1 ? '' : 's'}`)
      } else {
        if (!plan.length) throw new Error(move === 'fecha' ? 'Elige una fecha posterior a la actual' : 'No hay jornadas que mover')
        const changes = plan.map(s => ({
          ids: Object.values((byId.get(s.key) as Jornada).matchdaysByCategory).map(md => md.id),
          from: s.from,
          to: s.to
        }))
        await shiftMatchdays(changes)
        onDone(`Calendario recorrido: ${plan.length} jornada${plan.length === 1 ? '' : 's'} movida${plan.length === 1 ? '' : 's'}`)
      }
    } catch (err) {
      console.error(err)
      setError((err as Error)?.message || 'No se pudo guardar')
      setBusy(false)
      setProgress('')
    }
  }

  const cta = mode === 'solo'
    ? `Posponer ${pending.length} partido${pending.length === 1 ? '' : 's'}`
    : `Recorrer ${plan.length} jornada${plan.length === 1 ? '' : 's'}`

  return (
    <Modal
      onClose={onClose}
      title={`Posponer la ${jornada.name}`}
      eyebrow="Jornadas"
      size="lg"
      className="mid mid--wide"
      error={error}
      busy={busy}
      hint={progress ? `Guardando ${progress}…` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button onClick={submit} disabled={busy || (mode === 'solo' ? pending.length === 0 : plan.length === 0)}>{busy ? 'Guardando…' : cta}</Button>
        </>
      }
    >
      <p className="mid-hint">
        {shortPlayDate(jornada.date)} · {own.length} partido{own.length === 1 ? '' : 's'}
        {withResult ? ` · ${withResult} con resultado (no se mueven)` : ''}
      </p>

      <div className="pjd-options" role="radiogroup" aria-label="Cómo posponer">
        <button type="button" role="radio" aria-checked={mode === 'solo'} className={`pjd-opt${mode === 'solo' ? ' is-on' : ''}`} onClick={() => setMode('solo')}>
          <span className="pjd-dot" aria-hidden="true" />
          <span><b>Solo posponer esta jornada</b><small>Sus partidos pendientes quedan en Pendientes por reprogramar. Las demás no se mueven.</small></span>
        </button>
        <button type="button" role="radio" aria-checked={mode === 'recorrer'} className={`pjd-opt${mode === 'recorrer' ? ' is-on' : ''}`} onClick={() => setMode('recorrer')}>
          <span className="pjd-dot" aria-hidden="true" />
          <span><b>Recorrer el calendario</b><small>Esta jornada y todas las siguientes se mueven. Horarios y canchas se quedan igual.</small></span>
        </button>
      </div>

      {mode === 'solo' && (
        <div className="mid-body">
          <div>
            <span className="mid-label">Motivo (aplica a todos sus partidos)</span>
            <PillGroup label="Motivo" options={POSTPONE_REASONS.map(r => ({ value: r.value as string, label: r.label }))} value={reason} onChange={setReason} />
          </div>
          {pending.length === 0 && <p className="mid-hint is-warn">Esta jornada no tiene partidos pendientes.</p>}
        </div>
      )}

      {mode === 'recorrer' && (
        <div className="mid-body">
          <div className="pjd-row">
            <span className="mid-label" style={{ margin: 0 }}>Mover</span>
            <PillGroup<Move> label="Mover" options={[{ value: '1', label: '1 semana' }, { value: '2', label: '2 semanas' }, { value: 'fecha', label: 'A una fecha…' }]} value={move} onChange={setMove} />
            {move === 'fecha' && <Field label="Nueva fecha" type="date" value={toDate} onChange={e => setToDate(e.target.value)} />}
          </div>
          <div className="pjd-row">
            <span className="mid-label" style={{ margin: 0 }}>Saltar fechas</span>
            {skip.map(d => (
              <button key={d} type="button" className="pjd-skip" onClick={() => setSkip(prev => prev.filter(x => x !== d))} aria-label={`Quitar ${shortPlayDate(d)}`}>
                {shortPlayDate(d)} ✕
              </button>
            ))}
            <input className="fs-input pjd-skip-input" type="date" value={skipDraft} onChange={e => setSkipDraft(e.target.value)} aria-label="Fecha a saltar" />
            <Button size="sm" variant="ghost" onClick={addSkip} disabled={!skipDraft}>+ Saltar</Button>
          </div>
          {plan.length > 0 ? (
            <div className="pjd-table" role="table" aria-label="Antes y ahora">
              <div className="pjd-tr is-head" role="row"><span role="columnheader">Jornada</span><span role="columnheader">Antes</span><span aria-hidden="true" /><span role="columnheader">Ahora</span></div>
              {plan.map(s => {
                const j = byId.get(s.key) as Jornada
                const pushed = s.to !== addDays(s.from, delta)
                return (
                  <div key={s.key} className="pjd-tr" role="row">
                    <b role="cell">{j.name}</b>
                    <span role="cell" className="pjd-old">{shortPlayDate(s.from)}</span>
                    <span aria-hidden="true">→</span>
                    <b role="cell">{shortPlayDate(s.to)}{pushed && <span className="pjd-pushed"> se recorre</span>}</b>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="mid-hint is-warn">{move === 'fecha' ? 'Elige una fecha posterior a la de la jornada.' : 'No hay jornadas con fecha para mover.'}</p>
          )}
          {(withResult > 0 || lockedLater > 0) && (
            <p className="mid-hint is-warn"><b>Ojo:</b> {withResult + lockedLater} partido{withResult + lockedLater === 1 ? '' : 's'} ya tiene{withResult + lockedLater === 1 ? '' : 'n'} resultado capturado. Esos no se mueven.</p>
          )}
        </div>
      )}
    </Modal>
  )
}

export default PostponeJornadaDialog
