import { useState } from 'react'
import type { CSSProperties } from 'react'

import { TeamSwitch } from './FieldRoster'
import { getContrastText, isValidHex } from '../../utils/colorMath'
import { orderByAttendance } from '../../utils/fieldRoster'
import type { FieldPlayer, FieldTeam } from '../../utils/fieldRoster'
import { disciplineByPlayer, KIND_LABELS, REASON_LABELS, REASONS } from '../../utils/discipline'
import type { Sanction, SanctionKind, SanctionReason } from '../../utils/discipline'

import './FieldDiscipline.css'

// Mejoras · B6 — Pestaña "Disciplina" del Modo cancha: amonestaciones y
// expulsiones por jugador (dos amonestaciones = expulsión) y comentarios
// generales del partido. Todo se guarda al instante y es público.

export type NewSanction = { player: FieldPlayer; team: FieldTeam; kind: SanctionKind; reason: SanctionReason; note: string }

function teamVars(team: FieldTeam) {
  const bg = isValidHex(team.primary_color ?? undefined) ? (team.primary_color as string) : '#3A3A42'
  return { '--team-bg': bg, '--team-fg': getContrastText(bg) } as CSSProperties
}

function Cards({ warnings, expelled }: { warnings: number; expelled: boolean }) {
  if (!warnings && !expelled) return null
  return (
    <span className="fd-cards" aria-hidden="true">
      {Array.from({ length: Math.min(warnings, 2) }, (_, k) => <span key={k} className="fd-card is-warn" />)}
      {expelled && <span className="fd-card is-out" />}
    </span>
  )
}

function SanctionForm({ player, busy, onCancel, onSave }: {
  player: FieldPlayer
  busy: boolean
  onCancel: () => void
  onSave: (kind: SanctionKind, reason: SanctionReason, note: string) => void
}) {
  const [kind, setKind] = useState<SanctionKind>('amonestacion')
  const [reason, setReason] = useState<SanctionReason | null>(null)
  const [note, setNote] = useState('')
  return (
    <div className="fd-form" role="group" aria-label={`Sanción a ${player.name}`}>
      <div className="fd-kinds">
        {(['amonestacion', 'expulsion'] as SanctionKind[]).map(k => (
          <button key={k} type="button" aria-pressed={kind === k} className={`fd-kind is-${k}${kind === k ? ' is-on' : ''}`} onClick={() => setKind(k)}>
            <span className={`fd-card ${k === 'expulsion' ? 'is-out' : 'is-warn'}`} aria-hidden="true" />
            {KIND_LABELS[k]}
          </button>
        ))}
      </div>
      <div className="fd-reasons" role="group" aria-label="Motivo">
        {REASONS.map(r => (
          <button key={r} type="button" aria-pressed={reason === r} className={reason === r ? 'is-on' : ''} onClick={() => setReason(r)}>
            {REASON_LABELS[r]}
          </button>
        ))}
      </div>
      <input
        className="fd-note"
        value={note}
        maxLength={280}
        onChange={e => setNote(e.target.value)}
        placeholder="Nota (opcional)"
        aria-label="Nota"
      />
      <div className="fd-form-actions">
        <button type="button" className="fd-cancel" onClick={onCancel}>Cancelar</button>
        <button type="button" className="fd-save" disabled={!reason || busy} onClick={() => reason && onSave(kind, reason, note)}>
          {busy ? 'Guardando…' : `Registrar ${KIND_LABELS[kind].toLowerCase()}`}
        </button>
      </div>
    </div>
  )
}

export function FieldDisciplinePanel({ teams, playersFor, attendance, sanctions, notes, disabled, busy, onAdd, onRemove, onSaveNotes }: {
  teams: [FieldTeam, FieldTeam]
  playersFor: (teamId: FieldTeam['id']) => FieldPlayer[]
  attendance: Record<string, boolean | undefined>
  sanctions: Sanction[]
  notes: string
  disabled: boolean
  busy: boolean
  onAdd: (s: NewSanction) => Promise<boolean>
  onRemove: (s: Sanction) => void
  onSaveNotes: (text: string) => Promise<boolean>
}) {
  const [side, setSide] = useState<0 | 1>(0)
  const [openId, setOpenId] = useState<number | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [savedNotes, setSavedNotes] = useState(false)
  const team = teams[side]
  const players = orderByAttendance(playersFor(team.id), attendance).filter(p => attendance[p.id] !== false)
  const byPlayer = disciplineByPlayer(sanctions)
  const countFor = (t: FieldTeam) => {
    const n = sanctions.filter(s => String(s.team_id) === String(t.id)).length
    return n ? `${n}` : ''
  }
  const teamOf = (s: Sanction) => teams.find(t => String(t.id) === String(s.team_id)) || teams[0]
  const playerName = (s: Sanction) => s.player?.name || teams.flatMap(t => playersFor(t.id)).find(p => String(p.id) === String(s.player_id))?.name || 'Jugador'
  const text = draft ?? notes

  async function save(player: FieldPlayer, kind: SanctionKind, reason: SanctionReason, note: string) {
    const ok = await onAdd({ player, team, kind, reason, note })
    if (ok) setOpenId(null)
  }

  async function saveNotes() {
    const ok = await onSaveNotes(text)
    if (ok) {
      setDraft(null)
      setSavedNotes(true)
    }
  }

  return (
    <div className="fr fd">
      <TeamSwitch teams={teams} value={side} onChange={v => { setSide(v); setOpenId(null) }} counts={[countFor(teams[0]), countFor(teams[1])]} />

      <p className="fr-help">Toca al jugador para registrar una amonestación o una expulsión. Dos amonestaciones en el partido cuentan como expulsión.</p>

      {players.length === 0 && <p className="fr-empty">Sin jugadores activos en {team.name}</p>}

      <ul className="fr-list" style={teamVars(team)}>
        {players.map(p => {
          const d = byPlayer[p.id]
          const open = openId === p.id
          return (
            <li key={p.id} className="fd-item">
              <div className="fr-row">
                <button
                  type="button"
                  className="fr-main"
                  aria-expanded={open}
                  disabled={disabled}
                  onClick={() => setOpenId(open ? null : p.id)}
                >
                  <span className="fr-num">{p.number ?? '–'}</span>
                  <span className="fr-who">
                    <b>{p.name}</b>
                    <span className={`fr-line${d?.expelled ? ' fd-out-text' : ''}`}>
                      {d?.expelled
                        ? d.byDoubleWarning ? 'Expulsado · doble amonestación' : 'Expulsado'
                        : d?.warnings ? '1 amonestación' : 'Sin sanciones'}
                    </span>
                  </span>
                  <Cards warnings={d?.warnings || 0} expelled={!!d?.expelled && !d.byDoubleWarning} />
                </button>
              </div>
              {open && (
                <SanctionForm player={p} busy={busy} onCancel={() => setOpenId(null)} onSave={(k, r, n) => save(p, k, r, n)} />
              )}
            </li>
          )
        })}
      </ul>

      {sanctions.length > 0 && (
        <section className="fd-log" aria-label="Sanciones del partido">
          <span className="fm-log-title">Sanciones del partido · {sanctions.length}</span>
          {[...sanctions].reverse().map(s => (
            <div key={s.id} className="fd-ev" style={teamVars(teamOf(s))}>
              <span className={`fd-card ${s.kind === 'expulsion' ? 'is-out' : 'is-warn'}`} aria-hidden="true" />
              <span className="fd-ev-text">
                <b>{playerName(s)}</b>
                <span>{[teamOf(s).name, KIND_LABELS[s.kind], REASON_LABELS[s.reason], s.note].filter(Boolean).join(' · ')}</span>
              </span>
              <button type="button" className="fd-remove" disabled={disabled || busy} onClick={() => onRemove(s)} aria-label={`Quitar ${KIND_LABELS[s.kind].toLowerCase()} de ${playerName(s)}`}>×</button>
            </div>
          ))}
        </section>
      )}

      <section className="fd-notes" aria-label="Comentarios del partido">
        <label className="fm-log-title" htmlFor="fd-notes">Comentarios del partido</label>
        <textarea
          id="fd-notes"
          value={text}
          maxLength={2000}
          rows={4}
          disabled={disabled}
          onChange={e => { setDraft(e.target.value); setSavedNotes(false) }}
          placeholder="Clima, incidentes, retrasos, algo que la liga deba saber… (lo ve todo el público)"
        />
        <div className="fd-notes-actions">
          {savedNotes && draft === null && <span className="fd-saved" role="status">✓ Guardado</span>}
          <button type="button" className="fd-save" disabled={disabled || busy || draft === null || draft === notes} onClick={saveNotes}>
            Guardar comentarios
          </button>
        </div>
      </section>
    </div>
  )
}
