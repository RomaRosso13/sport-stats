import type { ReactNode } from 'react'
import './ConfirmDialog.css'
import { Button, HoldButton, Modal } from '../ui'

// Rediseño de modales: confirmación con el modal compartido. Para borrar
// cosas importantes (`hold`), el botón hay que mantenerlo presionado.
type Props = {
  title?: ReactNode
  message?: ReactNode
  eyebrow?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  hold?: boolean
  onConfirm: () => void
  onCancel: () => void
}

const TrashIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
)
const AskIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.5" /></svg>
)

function ConfirmDialog({ title, message, eyebrow, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger, hold, onConfirm, onCancel }: Props) {
  return (
    <Modal
      onClose={onCancel}
      alert
      size="sm"
      tone={danger ? 'danger' : 'default'}
      icon={danger ? <TrashIcon /> : <AskIcon />}
      eyebrow={eyebrow ?? (danger && hold ? 'No se puede deshacer' : undefined)}
      title={title || (danger ? '¿Eliminar?' : '¿Confirmar?')}
      className="fs-confirm"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
          {danger && hold
            ? <HoldButton onConfirm={onConfirm}>{confirmLabel === 'Confirmar' ? 'Mantén para eliminar' : `Mantén para ${confirmLabel.toLowerCase()}`}</HoldButton>
            : <Button variant={danger ? 'danger' : 'solid'} onClick={onConfirm} data-autofocus>{confirmLabel}</Button>}
        </>
      }
      hint={danger && hold ? 'Mantenlo presionado 1 segundo' : undefined}
    >
      {message && <p className="fs-confirm-message">{message}</p>}
    </Modal>
  )
}

export default ConfirmDialog
