import { useState } from 'react'

import { updateLeagueForfeitPoints } from '../../services/league.service'
import { Button, Field, SectionHeader } from '../ui'

// Mejoras · B3 — marcador que se registra cuando un equipo no se presenta.
function ForfeitConfig({ league, onSaved }: { league: { id: number | string; forfeit_points?: number | null }; onSaved?: () => void }) {
  const [points, setPoints] = useState(String(league.forfeit_points ?? 6))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const n = Math.round(Number(points))
    if (!(n >= 1 && n <= 99)) { setError('Escribe un número del 1 al 99'); return }
    try {
      setSaving(true)
      setError('')
      await updateLeagueForfeitPoints(league.id, n)
      setSaved(true)
      onSaved?.()
    } catch (err) {
      const msg = String((err as Error)?.message || '')
      setError(msg.includes('forfeit_points') ? 'Falta correr el script 2026-12-17_reschedule.sql en Supabase.' : msg || 'No se pudo guardar')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="cfg-form" onSubmit={handleSubmit} style={{ marginTop: 28 }}>
      <SectionHeader as="h3" title="Forfeit" />
      <p className="cfg-help">Marcador que se registra cuando un equipo no se presenta. Cuenta como victoria y derrota en la tabla.</p>
      <Field label="Puntos del ganador" type="number" min="1" max="99" value={points} onChange={e => { setPoints(e.target.value); setSaved(false) }} hint={`Quedaría ${Math.round(Number(points)) || 0}–0`} />
      {error && <p className="modal-error">{error}</p>}
      <div className="cfg-actions">
        {saved && <span className="cfg-saved" role="status">✓ Guardado</span>}
        <Button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
      </div>
    </form>
  )
}

export default ForfeitConfig
