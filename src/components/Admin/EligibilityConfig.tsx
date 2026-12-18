import { useMemo, useState } from 'react'
import { Button, SectionHeader, Stepper, Toggle } from '../ui'
import { useCategory } from '../../context/CategoryContext'
import { useEligibility } from '../../hooks/useEligibility'
import { updateLeagueEligibility } from '../../services/eligibility.service'
import { hasAnyRule, normalizeRules } from '../../utils/eligibility'
import type { EligibilityRules } from '../../utils/eligibility'
import './EligibilityPanel.css'
import './EligibilityConfig.css'
import { trackAction } from '../../libs/tracker'

// Mejoras · B7 — Configuración → Playoffs (maqueta "Configuración · reglas
// que se prenden y apagan"). A la derecha, cuántos quedarían elegibles en
// la categoría que tienes abierta, con las reglas como están en pantalla.

type League = { id: number | string; eligibility?: unknown }

function Preview({ categoryId, rules }: { categoryId: number | string; rules: EligibilityRules }) {
  const elig = useEligibility(categoryId, rules)
  const counts = useMemo(() => {
    let total = 0, ok = 0, risk = 0, games = 0, late = 0, suspended = 0
    elig.teams.forEach(t => (t.Player || []).filter(p => p.active !== false).forEach(p => {
      const e = elig.evaluate(p.id, t.id)
      if (!e) return
      total++
      if (e.status === 'ok') ok++
      if (e.status === 'risk') risk++
      if (rules.minGames.on && e.played < e.needed) games++
      if (e.late) late++
      if (e.suspension) suspended++
    }))
    return { total, ok, risk, games, late, suspended }
  }, [elig, rules])

  if (!hasAnyRule(rules)) return <p className="elc-none">Sin reglas prendidas: todos los del roster son elegibles.</p>
  if (elig.error) return <p className="modal-error">{elig.error}</p>
  if (elig.loading) return <p className="elc-none">Calculando…</p>
  const pct = counts.total ? Math.round((counts.ok / counts.total) * 100) : 0
  return (
    <>
      <div className="elc-big"><b>{counts.ok}</b><span>de {counts.total} jugadores elegibles</span></div>
      <div className="elc-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <ul className="elc-list">
        {rules.minGames.on && <li><span>Les faltan partidos</span><b>{counts.games}</b></li>}
        {rules.minGames.on && counts.risk > 0 && <li className="is-sub"><span>…de ellos aún pueden llegar</span><b>{counts.risk}</b></li>}
        {rules.deadline.on && <li><span>Alta después de la fecha</span><b>{counts.late}</b></li>}
        {rules.suspension.on && <li><span>Suspendidos</span><b>{counts.suspended}</b></li>}
      </ul>
    </>
  )
}

function EligibilityConfig({ league, onSaved }: { league: League; onSaved?: () => void }) {
  const { category } = useCategory()
  const saved = useMemo(() => normalizeRules(league.eligibility), [league.eligibility])
  const [rules, setRules] = useState<EligibilityRules>(saved)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const set = (patch: Partial<EligibilityRules>) => { setRules(r => ({ ...r, ...patch })); setDone(false) }
  const dirty = JSON.stringify(rules) !== JSON.stringify(saved)
  const deadlineMissing = rules.deadline.on && !rules.deadline.date
  const previewRules = useMemo(() => normalizeRules(rules), [rules])

  async function save() {
    try {
      setSaving(true)
      setError('')
      await updateLeagueEligibility(league.id, hasAnyRule(rules) ? rules : null)
      trackAction('eligibility') // Mejoras · E3
      setDone(true)
      onSaved?.()
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar. ¿Ya corriste el script 2026-12-18_elegibilidad.sql en Supabase?')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="adm-split elc">
      <section className="adm-main">
        <SectionHeader title="Elegibilidad para playoffs" />
        <p className="cfg-help">Quién puede jugar la liguilla. Prende solo las reglas que use tu liga; si no prendes ninguna, todos los del roster son elegibles. Nunca se bloquea la captura: se avisa y se pide confirmar.</p>

        <div className={`elc-rule${rules.minGames.on ? ' is-on' : ''}`}>
          <Toggle
            checked={rules.minGames.on}
            onChange={on => set({ minGames: { ...rules.minGames, on } })}
            label={<span><b>Mínimo de partidos jugados</b><small>Cuenta la asistencia de temporada regular (no amistosos ni playoffs).</small></span>}
          />
          {rules.minGames.on && (
            <div className="elc-detail">
              <Stepper value={rules.minGames.n} min={1} max={50} label="partidos mínimos" onChange={n => set({ minGames: { on: true, n } })} />
              <span>partido{rules.minGames.n === 1 ? '' : 's'} con asistencia</span>
            </div>
          )}
        </div>

        <div className={`elc-rule${rules.deadline.on ? ' is-on' : ''}`}>
          <Toggle
            checked={rules.deadline.on}
            onChange={on => set({ deadline: { ...rules.deadline, on } })}
            label={<span><b>Fecha límite de registro</b><small>Solo juegan los que se dieron de alta en el roster a más tardar ese día.</small></span>}
          />
          {rules.deadline.on && (
            <label className="elc-detail elc-date">
              Registro hasta el
              <input className="fs-input" type="date" value={rules.deadline.date || ''} onChange={e => set({ deadline: { on: true, date: e.target.value || null } })} />
            </label>
          )}
        </div>

        <div className={`elc-rule${rules.suspension.on ? ' is-on' : ''}`}>
          <Toggle
            checked={rules.suspension.on}
            onChange={on => set({ suspension: { ...rules.suspension, on } })}
            label={<span><b>Sin suspensión</b><small>Una expulsión en Modo cancha (o 2 amonestaciones en el mismo partido) suspende los siguientes partidos de su equipo.</small></span>}
          />
          {rules.suspension.on && (
            <div className="elc-detail">
              <Stepper value={rules.suspension.n} min={1} max={10} label="partidos de suspensión" onChange={n => set({ suspension: { on: true, n } })} />
              <span>partido{rules.suspension.n === 1 ? '' : 's'} de suspensión · el admin la puede perdonar en Equipos</span>
            </div>
          )}
        </div>

        {deadlineMissing && <p className="modal-error">Elige la fecha límite o apaga esa regla.</p>}
        {error && <p className="modal-error">{error}</p>}
        <div className="cfg-actions">
          {done && <span className="cfg-saved" role="status">✓ Guardado</span>}
          <Button onClick={save} disabled={saving || !dirty || deadlineMissing}>{saving ? 'Guardando…' : 'Guardar reglas'}</Button>
        </div>
      </section>

      <aside className="adm-side elc-side">
        <span className="elc-eyebrow">Con estas reglas{category?.type ? ` · ${category.type}` : ''}</span>
        {category ? <Preview categoryId={category.id} rules={previewRules} /> : <p className="elc-none">Elige una categoría para ver cuántos quedan elegibles.</p>}
        <p className="elc-note">Si alguien no cumple, al capturar un partido de playoff se marca “No elegible” y se pide confirmar. Queda anotado en la actividad de la liga.</p>
      </aside>
    </div>
  )
}

export default EligibilityConfig
