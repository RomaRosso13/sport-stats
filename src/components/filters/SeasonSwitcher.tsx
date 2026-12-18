import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'

import { useToast } from '../../context/ToastContext'
import { latestSeasonFor, seasonMeta } from '../../utils/seasonNav'
import type { SeasonLike } from '../../utils/seasonNav'

import './SeasonSwitcher.css'

// Selector de temporada visible en todo el sitio (cabecera pública, menú
// lateral del admin y menú móvil): dice en qué temporada estás y deja
// cambiarla desde un menú con cada temporada, su circuito y cuál es la actual.
// `variant`:
//  - 'header': junto al nombre de la liga.
//  - 'panel': bloque a todo lo ancho (menú del admin y menú móvil).

type Props = {
  seasons: SeasonLike[]
  season: SeasonLike | null
  onChange: (season: SeasonLike) => void
  variant?: 'header' | 'panel'
  /** Liga (slug) para el enlace "Administrar temporadas". */
  manageHref?: string | null
  className?: string
}

function CalendarGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  )
}

function SeasonSwitcher({ seasons, season, onChange, variant = 'header', manageHref, className = '' }: Props) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    // Enfoca la temporada elegida al abrir.
    const current = listRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]') || listRef.current?.querySelector('button')
    current?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  if (!season) return null
  const many = seasons.length > 1
  const meta = seasonMeta(season, seasons)

  function pick(next: SeasonLike) {
    setOpen(false)
    if (String(next.id) === String(season?.id)) return
    onChange(next)
    toast.success(`Ahora ves la temporada ${next.name}`)
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation()
      setOpen(false)
      rootRef.current?.querySelector<HTMLButtonElement>('.ssw-trigger')?.focus()
      return
    }
    if (!open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    e.preventDefault()
    const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button') || [])]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = e.key === 'ArrowDown' ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1)
    items[next]?.focus()
  }

  const body = (
    <>
      <span className="ssw-icon"><CalendarGlyph /></span>
      <span className="ssw-text">
        <span className="ssw-eyebrow">Temporada{meta.isLatest ? '' : ' anterior'}</span>
        <span className="ssw-name">{season.name}</span>
      </span>
      {season.circuit && <span className="ssw-circuit">{season.circuit}</span>}
      {many && <span className="ssw-caret" aria-hidden="true" />}
    </>
  )

  return (
    <div
      ref={rootRef}
      className={`ssw ssw--${variant}${meta.isLatest ? '' : ' is-past'}${open ? ' is-open' : ''} ${className}`.trim()}
      onKeyDown={onKey}
    >
      {many ? (
        <button
          type="button"
          className="ssw-trigger"
          aria-haspopup="true"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={`Temporada: ${season.name}. Cambiar de temporada`}
          onClick={() => setOpen(v => !v)}
        >
          {body}
        </button>
      ) : (
        <span className="ssw-trigger is-static" title={`Temporada ${season.name}`}>{body}</span>
      )}

      {open && (
        <div className="ssw-menu" id={menuId}>
          <span className="ssw-menu-title">Cambiar de temporada</span>
          <ul ref={listRef} className="ssw-list" role="menu">
            {seasons.map(s => {
              const on = String(s.id) === String(season.id)
              const m = seasonMeta(s, seasons)
              return (
                <li key={s.id} role="none">
                  <button type="button" role="menuitemradio" aria-checked={on} className={`ssw-item${on ? ' is-on' : ''}`} onClick={() => pick(s)}>
                    <span className="ssw-item-text">
                      <b>{s.name}</b>
                      <small>{[s.circuit, m.isLatest ? 'Actual' : 'Anterior'].filter(Boolean).join(' · ')}</small>
                    </span>
                    {on && <span className="ssw-check" aria-hidden="true">✓</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          {manageHref && (
            <Link to={manageHref} className="ssw-manage" onClick={() => setOpen(false)}>Administrar temporadas →</Link>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Aviso cuando la temporada elegida no es la más reciente de su circuito,
 * para que nadie capture o consulte la temporada equivocada sin darse cuenta.
 */
export function SeasonNotice({ seasons, season, onChange, className = '' }: {
  seasons: SeasonLike[]
  season: SeasonLike | null
  onChange: (season: SeasonLike) => void
  className?: string
}) {
  if (!season) return null
  const latest = latestSeasonFor(season, seasons)
  if (!latest || String(latest.id) === String(season.id)) return null
  return (
    <div className={`ssw-notice ${className}`.trim()} role="status">
      <span className="ssw-notice-dot" aria-hidden="true" />
      <span>Estás viendo <b>{season.name}</b>, una temporada anterior.</span>
      <button type="button" className="ssw-notice-btn" onClick={() => onChange(latest)}>
        Ir a {latest.name}
      </button>
    </div>
  )
}

export default SeasonSwitcher
