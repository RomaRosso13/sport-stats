import { useState } from 'react'

import { updateLeagueStatLabels, updateLeagueStatsConfig } from '../../services/league.service'
import {
  STAT_KEYS, CUSTOM_STAT_KEYS, MAX_CUSTOM_STATS, DEFAULT_STAT_LABELS,
  getStatLabels, normalizeStatsConfig
} from '../../constants/statFields'
import { Button, Field, Toggle } from '../ui'

import './StatsConfigEditor.css'

// Mejoras · C1 — qué estadísticas usa la liga: las 4 de siempre (se pueden
// renombrar o apagar) y hasta 4 propias. Lo que se apaga deja de mostrarse en
// Modo cancha, líderes, perfiles, comparador, historia e imágenes; los datos
// ya capturados no se borran.

type Side = 'ofensa' | 'defensa'
type CustomStat = { key: string; label: string; short: string; side: Side }
type League = { id: number | string; stats_config?: unknown; [k: string]: unknown }

function StatsConfigEditor({ league }: { league: League }) {
  const initial = normalizeStatsConfig(league.stats_config)
  const [labels, setLabels] = useState<Record<string, string>>(() => getStatLabels(league))
  const [off, setOff] = useState<string[]>(initial.off)
  const [custom, setCustom] = useState<CustomStat[]>(initial.custom)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const activeCount = STAT_KEYS.filter(k => !off.includes(k)).length + custom.filter(c => c.label.trim()).length

  function toggleBase(key: string, on: boolean) {
    setOff(prev => on ? prev.filter(k => k !== key) : [...prev, key])
  }

  function addCustom() {
    const free = CUSTOM_STAT_KEYS.find(k => !custom.some(c => c.key === k))
    if (!free) return
    setCustom(prev => [...prev, { key: free, label: '', short: '', side: 'ofensa' }])
  }

  function patchCustom(key: string, patch: Partial<CustomStat>) {
    setCustom(prev => prev.map(c => c.key === key ? { ...c, ...patch } : c))
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (activeCount === 0) {
      setError('Deja al menos una estadística encendida.')
      return
    }
    try {
      setSaving(true)
      setError('')
      await updateLeagueStatLabels(league.id, labels)
      try {
        await updateLeagueStatsConfig(league.id, {
          off,
          custom: custom.filter(c => c.label.trim()).map(c => ({ ...c, label: c.label.trim(), short: c.short.trim() || c.label.trim().slice(0, 10) }))
        })
      } catch (err) {
        const msg = String((err as Error)?.message || '')
        if (msg.includes('stats_config')) throw new Error('Falta correr el script 2026-12-17_stats_config.sql en Supabase.', { cause: err })
        throw err
      }
      // Recarga para que toda la app tome la configuración nueva.
      window.location.reload()
    } catch (err) {
      console.error(err)
      setError((err as Error)?.message || 'No se pudo guardar')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSave} className="sce">
      <h3 className="sce-title">Las de siempre</h3>
      <p className="cfg-help">Cámbiales el nombre o apágalas si tu liga no las cuenta.</p>
      <ul className="sce-list">
        {STAT_KEYS.map(key => {
          const on = !off.includes(key)
          return (
            <li key={key} className={`sce-row${on ? '' : ' is-off'}`}>
              <Toggle checked={on} onChange={v => toggleBase(key, v)} ariaLabel={`Usar ${labels[key]}`} />
              <Field
                label={DEFAULT_STAT_LABELS[key]}
                value={labels[key]}
                placeholder={DEFAULT_STAT_LABELS[key]}
                disabled={!on}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLabels(prev => ({ ...prev, [key]: e.target.value }))}
              />
            </li>
          )
        })}
      </ul>

      <h3 className="sce-title">Propias de la liga</h3>
      <p className="cfg-help">Hasta {MAX_CUSTOM_STATS}. Ej. Banderas, Bloqueos, Recepciones. Se capturan en Modo cancha y salen en líderes, perfiles e imágenes.</p>
      {custom.length > 0 && (
        <ul className="sce-list">
          {custom.map(c => (
            <li key={c.key} className="sce-row sce-custom">
              <Field
                label="Nombre"
                value={c.label}
                maxLength={40}
                placeholder="Ej. Banderas"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => patchCustom(c.key, { label: e.target.value })}
              />
              <Field
                label="Corto"
                value={c.short}
                maxLength={10}
                placeholder="Ej. Band."
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => patchCustom(c.key, { short: e.target.value })}
              />
              <Field
                as="select"
                label="Lado"
                value={c.side}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => patchCustom(c.key, { side: e.target.value as Side })}
              >
                <option value="ofensa">Ofensa</option>
                <option value="defensa">Defensa</option>
              </Field>
              <Button type="button" variant="ghost" size="sm" onClick={() => setCustom(prev => prev.filter(x => x.key !== c.key))}>
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {custom.length < MAX_CUSTOM_STATS && (
        <Button type="button" variant="ghost" size="sm" onClick={addCustom}>+ Agregar estadística</Button>
      )}
      <p className="sce-note">Si quitas una y luego la vuelves a agregar en el mismo lugar, regresan sus datos.</p>

      {error && <p className="modal-error">{error}</p>}
      <div className="cfg-actions">
        <Button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar estadísticas'}</Button>
      </div>
    </form>
  )
}

export default StatsConfigEditor
