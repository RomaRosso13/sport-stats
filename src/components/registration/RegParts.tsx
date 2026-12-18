import type { ReactNode } from 'react'

import { Field } from '../ui'
import { POSITIONS, STATUS_LABEL } from '../../utils/registration'
import type { PlayerDraft, RegFields, RegStatus } from '../../utils/registration'

// Mejoras · B9 — Piezas compartidas de la inscripción (capitán, jugador y admin).

const svg = (d: ReactNode, size = 16, width = 2.2) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)

const ICONS = {
  link: (s?: number) => svg(<><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>, s),
  copy: (s?: number) => svg(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></>, s),
  share: (s?: number) => svg(<><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" /><path d="M12 3v12M7 8l5-5 5 5" /></>, s),
  check: (s?: number) => svg(<path d="M5 12l5 5L20 7" />, s, 2.6),
  x: (s?: number) => svg(<path d="M6 6l12 12M18 6L6 18" />, s, 2.4),
  warn: (s?: number) => svg(<><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></>, s, 2.4),
  clock: (s?: number) => svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, s, 2.4),
  edit: (s?: number) => svg(<path d="M4 20h4L19 9l-4-4L4 16z" />, s),
  user: (s?: number) => svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>, s),
  plus: (s?: number) => svg(<path d="M12 5v14M5 12h14" />, s),
  trash: (s?: number) => svg(<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></>, s),
  coin: (s?: number) => svg(<><circle cx="12" cy="12" r="9" /><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2" /></>, s),
  refresh: (s?: number) => svg(<><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>, s)
}

export type RegIconName = keyof typeof ICONS

export function RegIcon({ name, size = 16 }: { name: RegIconName; size?: number }) {
  return <>{ICONS[name](size)}</>
}

const STATUS_ICON: Record<RegStatus, RegIconName> = {
  draft: 'edit',
  pending: 'clock',
  changes: 'edit',
  waitlist: 'clock',
  approved: 'check',
  rejected: 'x'
}

export function StatusPill({ status }: { status: RegStatus }) {
  return <span className={`rg-pill rg-pill--${status}`}><RegIcon name={STATUS_ICON[status]} size={13} />{STATUS_LABEL[status]}</span>
}

export function PaidPill({ paid }: { paid: boolean }) {
  return <span className={`rg-pill${paid ? ' rg-pill--paid' : ''}`}><RegIcon name="coin" size={13} />{paid ? 'Pagado' : 'Pago pendiente'}</span>
}

export function Steps({ current }: { current: 0 | 1 | 2 }) {
  return (
    <ol className="rg-steps" aria-label={`Paso ${current + 1} de 3`}>
      {['Equipo', 'Jugadores', 'Enviar'].map((s, i) => (
        <li key={s} className={i <= current ? 'is-done' : ''} aria-current={i === current ? 'step' : undefined}>{i + 1}. {s}</li>
      ))}
    </ol>
  )
}

export function TeamLogo({ name, color, color2, size = 48 }: { name: string; color?: string | null; color2?: string | null; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()
  return (
    <span className="rg-logo" aria-hidden="true" style={{ width: size, height: size, background: color || 'var(--ink)', color: color2 || '#fff' }}>
      {initials || '?'}
    </span>
  )
}

/** Nombre, número, posición (+ fecha y teléfono si la liga los pide). */
export function PlayerFields({ value, onChange, fields, takenNumbers = [], nameLabel = 'Nombre del jugador', autoFocus }: {
  value: PlayerDraft
  onChange: (v: PlayerDraft) => void
  fields: Required<RegFields>
  takenNumbers?: number[]
  nameLabel?: string
  autoFocus?: boolean
}) {
  const set = (patch: Partial<PlayerDraft>) => onChange({ ...value, ...patch })
  const taken = value.number !== '' && takenNumbers.includes(Number(value.number))
  return (
    <>
      <Field label={nameLabel} value={value.name} onChange={e => set({ name: e.target.value })} maxLength={60} autoComplete="name" required autoFocus={autoFocus} />
      {(fields.number || fields.position) && (
        <div className="rg-row">
          {fields.number && (
            <Field
              label="Número"
              inputMode="numeric"
              value={value.number}
              onChange={e => set({ number: e.target.value.replace(/\D/g, '').slice(0, 3) })}
              hint={taken ? undefined : 'De 0 a 999'}
              error={taken ? 'Ese número ya lo tiene alguien del equipo' : undefined}
              required
            />
          )}
          {fields.position && (
            <Field as="select" label="Posición" value={value.position} onChange={e => set({ position: e.target.value })}>
              <option value="">Sin definir</option>
              {POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
            </Field>
          )}
        </div>
      )}
      {(fields.birthdate || fields.phone) && (
        <div className="rg-row">
          {fields.birthdate && <Field label="Fecha de nacimiento" type="date" value={value.birthdate} onChange={e => set({ birthdate: e.target.value })} />}
          {fields.phone && <Field label="Teléfono" type="tel" inputMode="tel" value={value.phone} onChange={e => set({ phone: e.target.value })} maxLength={30} autoComplete="tel" />}
        </div>
      )}
    </>
  )
}
