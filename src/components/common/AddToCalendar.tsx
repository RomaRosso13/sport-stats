import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useToast } from '../../context/ToastContext'
import {
  buildIcs, downloadIcs, googleCalendarUrl, googleSubscribeUrl, matchToEvent, teamFeedUrl, webcalUrl
} from '../../utils/calendarExport'
import type { CalendarMatch } from '../../utils/calendarExport'
import './AddToCalendar.css'

// Mejoras · A3 — "Agregar al calendario".
//  · match: un partido → Google Calendar o archivo .ics (Apple, Outlook…).
//  · team: el equipo → suscripción que se actualiza sola (Apple/Outlook o
//    Google) o descarga de todos sus partidos de una vez.

type Option = { label: string; hint?: string; onSelect: () => void }

type Props =
  | { mode: 'match'; match: CalendarMatch; leagueName?: string; leagueSlug?: string; className?: string; label?: string }
  | { mode: 'team'; team: { id: string | number; name: string }; matches: CalendarMatch[]; leagueName?: string; leagueSlug?: string; className?: string; label?: string }

function matchUrl(leagueSlug: string | undefined, id: string | number) {
  return leagueSlug ? `${window.location.origin}/${leagueSlug}/partido/${id}` : undefined
}

function AddToCalendar(props: Props) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const [pos, setPos] = useState<CSSProperties | null>(null)

  // El menú vive en <body> (las portadas de color recortan lo que se sale)
  // y se coloca junto al botón; si no cabe abajo, se abre hacia arriba.
  useLayoutEffect(() => {
    if (!open) return
    function place() {
      const btn = buttonRef.current?.getBoundingClientRect()
      if (!btn) return
      const menuH = menuRef.current?.offsetHeight || 220
      const menuW = Math.max(250, menuRef.current?.offsetWidth || 250)
      const below = window.innerHeight - btn.bottom
      const up = below < menuH + 16 && btn.top > menuH + 16
      const left = Math.min(Math.max(8, btn.left), window.innerWidth - menuW - 8)
      setPos(up
        ? { left, bottom: window.innerHeight - btn.top + 8, transformOrigin: 'bottom left' }
        : { left, top: btn.bottom + 8, transformOrigin: 'top left' })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      const t = e.target as Node
      if (!wrapRef.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus() }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const { leagueName, leagueSlug } = props
  let options: Option[] = []

  if (props.mode === 'match') {
    const ev = matchToEvent(props.match, { leagueName, url: matchUrl(leagueSlug, props.match.id) })
    if (!ev) return null
    options = [
      { label: 'Google Calendar', onSelect: () => window.open(googleCalendarUrl(ev), '_blank', 'noopener') },
      {
        label: 'Apple, Outlook y otros',
        hint: 'Descarga un archivo .ics',
        onSelect: () => downloadIcs(`${props.match.local_team?.name}-vs-${props.match.visit_team?.name}`, buildIcs([ev], leagueName || 'FlagStats'))
      }
    ]
  } else {
    const { team, matches } = props
    const feed = teamFeedUrl(team.id)
    const calName = [team.name, leagueName].filter(Boolean).join(' · ')
    const upcoming = matches.filter(m => m.date)
    if (feed) {
      options.push(
        { label: 'Suscribirme en Apple u Outlook', hint: 'Se actualiza solo si cambia un horario', onSelect: () => { window.location.href = webcalUrl(feed) } },
        { label: 'Suscribirme en Google Calendar', hint: 'Se actualiza solo', onSelect: () => window.open(googleSubscribeUrl(feed), '_blank', 'noopener') },
        {
          label: 'Copiar enlace de suscripción',
          onSelect: async () => {
            try {
              await navigator.clipboard.writeText(webcalUrl(feed))
              toast.success('Enlace copiado')
            } catch {
              toast.error('No se pudo copiar el enlace')
            }
          }
        }
      )
    }
    if (upcoming.length) {
      options.push({
        label: `Descargar sus ${upcoming.length} partidos`,
        hint: 'Archivo .ics, no se actualiza',
        onSelect: () => {
          const events = upcoming.map(m => matchToEvent(m, { leagueName, url: matchUrl(leagueSlug, m.id) })).filter(Boolean)
          downloadIcs(`partidos-${team.name}`, buildIcs(events, calName))
        }
      })
    }
    if (!options.length) return null
  }

  return (
    <div className={`atc ${props.className || ''}`.trim()} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="atc-btn"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => { setPos(null); setOpen(o => !o) }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
          <path d="M3.5 10h17M8 3v4M16 3v4M12 13.5v4M10 15.5h4" />
        </svg>
        {props.label || (props.mode === 'team' ? 'Calendario del equipo' : 'Agregar al calendario')}
      </button>
      {open && createPortal(
        <div
          id={menuId}
          ref={menuRef}
          className="atc-menu"
          role="group"
          aria-label="Agregar al calendario"
          style={pos ?? { visibility: 'hidden', top: 0, left: 0 }}
        >
          {options.map(o => (
            <button key={o.label} type="button" onClick={() => { setOpen(false); o.onSelect() }}>
              <span className="atc-label">{o.label}</span>
              {o.hint && <span className="atc-hint">{o.hint}</span>}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  )
}

export default AddToCalendar
