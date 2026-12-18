import { useState } from 'react'

import { Button, Field, SectionHeader, Toggle } from '../ui'
import { useToast } from '../../context/ToastContext'
import { updateCategoryRegistration, updateSeasonRegistration } from '../../services/registration.service'
import { fieldsOf } from '../../utils/registration'
import type { RegFields } from '../../utils/registration'

// Mejoras · B9 — Ajustes de inscripción (maqueta "Admin: ajustes"):
// abrir/cerrar, fecha de cierre, cupo de jugadores, categorías y lugares,
// qué datos pedir y reglamento.

export type SeasonReg = {
  id: number
  name: string
  registration_open: boolean
  registration_closes: string | null
  registration_min_players: number
  registration_max_players: number
  registration_rules: string | null
  registration_self_join: boolean
  registration_fields: RegFields
}
export type CategoryReg = { id: number; type: string; registration_enabled?: boolean | null; registration_slots?: number | null }

type CatDraft = { id: number; name: string; enabled: boolean; slots: string }

const FIELD_OPTIONS: { key: keyof Required<RegFields>; label: string; hint: string }[] = [
  { key: 'number', label: 'Número de jersey', hint: 'Obligatorio para cada jugador' },
  { key: 'position', label: 'Posición', hint: 'Opcional para el jugador' },
  { key: 'birthdate', label: 'Fecha de nacimiento', hint: 'Solo si hay categorías por edad' },
  { key: 'phone', label: 'Teléfono de cada jugador', hint: 'Solo lo ve el admin' }
]

function RegistrationSettings({ season, categories, taken, onSaved, onCancel }: {
  season: SeasonReg
  categories: CategoryReg[]
  taken: Record<number, number>
  onSaved: () => void
  onCancel: () => void
}) {
  const toast = useToast()
  const [open, setOpen] = useState(!!season.registration_open)
  const [closes, setCloses] = useState(season.registration_closes || '')
  const [minP, setMinP] = useState(String(season.registration_min_players ?? 8))
  const [maxP, setMaxP] = useState(String(season.registration_max_players ?? 20))
  const [rules, setRules] = useState(season.registration_rules || '')
  const [selfJoin, setSelfJoin] = useState(season.registration_self_join !== false)
  const [fields, setFields] = useState(fieldsOf(season.registration_fields))
  const initialCats: CatDraft[] = categories.map(c => ({
    id: c.id, name: c.type, enabled: c.registration_enabled !== false, slots: c.registration_slots == null ? '' : String(c.registration_slots)
  }))
  const [cats, setCats] = useState<CatDraft[]>(initialCats)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    const min = Number(minP)
    const max = Number(maxP)
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 60 || min > max) {
      setError('El cupo de jugadores debe ir de 1 a 60 y el mínimo no puede pasar del máximo')
      return
    }
    try {
      setSaving(true)
      setError('')
      await updateSeasonRegistration(season.id, { open, closes, minPlayers: min, maxPlayers: max, rules, selfJoin, fields })
      const changed = cats.filter(c => {
        const before = initialCats.find(b => b.id === c.id)
        return !before || before.enabled !== c.enabled || before.slots !== c.slots
      })
      for (const c of changed) await updateCategoryRegistration(c.id, { enabled: c.enabled, slots: c.slots })
      toast.success(open ? 'Inscripciones guardadas' : 'Inscripciones cerradas')
      onSaved()
    } catch (err) {
      console.error(err)
      setError((err as Error).message || 'No se pudo guardar. ¿Ya corriste el script 2026-12-18_inscripcion.sql?')
    } finally {
      setSaving(false)
    }
  }

  const setCat = (id: number, patch: Partial<CatDraft>) => setCats(prev => prev.map(c => (c.id === id ? { ...c, ...patch } : c)))

  return (
    <div className="ins-settings">
      <div className="ins-col">
        <section className="ins-card">
          <Toggle checked={open} onChange={setOpen} label={<span className="ins-toggle-label"><b>Inscripciones abiertas</b><span>Mientras estén abiertas, el enlace acepta solicitudes.</span></span>} />
          <div className="ins-row">
            <Field label="Cierran el" type="date" value={closes} onChange={e => setCloses(e.target.value)} hint="Vacío = hasta que las cierres tú." />
            <div className="ins-row ins-row--tight">
              <Field label="Mínimo de jugadores" inputMode="numeric" value={minP} onChange={e => setMinP(e.target.value.replace(/\D/g, '').slice(0, 2))} />
              <Field label="Máximo" inputMode="numeric" value={maxP} onChange={e => setMaxP(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            </div>
          </div>
        </section>

        <section className="ins-card">
          <SectionHeader as="h2" plain title="Categorías y lugares" />
          {cats.length === 0 ? (
            <p className="ins-muted">Esta temporada no tiene categorías todavía. Créalas en el Gestor de temporada.</p>
          ) : (
            <table className="ins-t">
              <thead><tr><th scope="col">Acepta</th><th scope="col">Categoría</th><th scope="col">Lugares</th><th scope="col"><span className="ins-sr">Equipos</span></th></tr></thead>
              <tbody>
                {cats.map(c => (
                  <tr key={c.id}>
                    <td><input type="checkbox" className="ins-check" checked={c.enabled} onChange={e => setCat(c.id, { enabled: e.target.checked })} aria-label={`Aceptar inscripciones en ${c.name}`} /></td>
                    <th scope="row">{c.name}</th>
                    <td><input className="fs-input ins-slots" inputMode="numeric" value={c.slots} placeholder="Sin límite" onChange={e => setCat(c.id, { slots: e.target.value.replace(/\D/g, '').slice(0, 3) })} aria-label={`Lugares en ${c.name}`} disabled={!c.enabled} /></td>
                    <td className="ins-muted">{taken[c.id] || 0} ya inscritos</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="ins-muted">Cuando una categoría se llena, los nuevos equipos quedan en lista de espera.</p>
        </section>
      </div>

      <div className="ins-col">
        <section className="ins-card">
          <SectionHeader as="h2" plain title="Qué datos pedir" />
          <div className="ins-fields">
            {FIELD_OPTIONS.map(o => (
              <label key={o.key} className="ins-opt">
                <input type="checkbox" className="ins-check" checked={fields[o.key]} onChange={e => setFields({ ...fields, [o.key]: e.target.checked })} />
                <span><b>{o.label}</b><span>{o.hint}</span></span>
              </label>
            ))}
          </div>
          <p className="ins-note">Del capitán siempre se pide nombre y teléfono o correo, para que la liga lo contacte. Entre menos datos pidas, menos tienes que cuidar.</p>
        </section>

        <section className="ins-card">
          <SectionHeader as="h2" plain title="Reglamento" />
          <Field as="textarea" label="Texto que deben aceptar" rows={5} value={rules} onChange={e => setRules(e.target.value)} maxLength={4000} hint="Cuota, fechas, reglas de roster… Vacío = no se pide aceptar nada." />
          <Toggle checked={selfJoin} onChange={setSelfJoin} label={<span className="ins-toggle-label"><b>Los jugadores se registran solos</b><span>El capitán recibe un enlace de su equipo para pasarlo al grupo.</span></span>} />
        </section>
      </div>

      <div className="ins-settings-foot">
        {error && <p className="fs-field-error" role="alert">{error}</p>}
        <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancelar</Button>
        <Button onClick={save} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
      </div>
    </div>
  )
}

export default RegistrationSettings
