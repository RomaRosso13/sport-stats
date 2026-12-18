import type { CSSProperties } from 'react'
import type { UndoView } from '../../utils/undoQueue'
import './UndoToast.css'

// Mejoras · B11 — El aviso oscuro de abajo con "Deshacer" (maqueta "Deshacer").

type Props = {
  view: UndoView
  onUndo: () => void
  onDismiss: () => void
  onPause: () => void
  onResume: () => void
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

function Icon({ view }: { view: UndoView }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (view.status === 'undoing') return <svg {...common} strokeWidth={2.4} className="undo-spin"><path d="M12 3a9 9 0 1 0 9 9" /></svg>
  if (view.status === 'done') return <svg {...common} strokeWidth={3}><path d="M5 12l5 5L20 7" /></svg>
  if (view.status === 'failed') return <svg {...common} strokeWidth={2.6}><path d="M12 7v6M12 17h.01" /></svg>
  if (view.icon === 'delete') return <svg {...common} strokeWidth={2}><path d="M4 7h16M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
  if (view.icon === 'edit') return <svg {...common} strokeWidth={2}><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
  return <svg {...common} strokeWidth={2.4}><path d="M5 12l5 5L20 7" /></svg>
}

function UndoToast({ view, onUndo, onDismiss, onPause, onResume }: Props) {
  const waiting = view.status === 'waiting'
  const busy = view.status === 'undoing'
  return (
    <div
      className={`undo-toast is-${view.status}`}
      role="status"
      aria-live="polite"
      onMouseEnter={onPause}
      onMouseLeave={onResume}
      onFocus={onPause}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) onResume() }}
    >
      <div className="undo-row">
        <span className="undo-icon"><Icon view={view} /></span>
        <div className="undo-text">
          <b>{view.title}</b>
          {view.detail && <span>{view.detail}</span>}
        </div>
        {waiting && <kbd className="undo-kbd" aria-hidden="true">{isMac ? '⌘' : 'Ctrl'} Z</kbd>}
        {(waiting || busy) && (
          <button type="button" className="undo-btn" onClick={onUndo} disabled={busy}>Deshacer</button>
        )}
        {(waiting || view.status === 'failed') && (
          <button type="button" className="undo-close" aria-label="Cerrar aviso" onClick={onDismiss}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        )}
      </div>
      {waiting && (
        <div className="undo-track" aria-hidden="true">
          <span
            key={view.id}
            className={view.paused ? 'is-paused' : ''}
            style={{ animationDuration: `${view.seconds}s` } as CSSProperties}
          />
        </div>
      )}
    </div>
  )
}

export default UndoToast
