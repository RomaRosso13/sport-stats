import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'

import Loader from '../components/common/Loader'
import { Button, Field } from '../components/ui'
import { PlayerFields, RegIcon, StatusPill, Steps, TeamLogo } from '../components/registration/RegParts'

import { useLeague } from '../context/LeagueContext'
import { useToast } from '../context/ToastContext'
import { useConfirm } from '../context/ConfirmContext'
import {
  getRegistration, removeRegistrationPlayer, saveRegistrationPlayer, submitRegistration, updateRegistration
} from '../services/registration.service'
import {
  draftFromPlayer, duplicateNumbers, EMPTY_PLAYER, fieldsOf, isEditable, loadRegSessions, saveRegSession, sessionFromHash,
  sessionHash, toPlayerPayload
} from '../utils/registration'
import type { PlayerDraft, RegSession, Registration } from '../utils/registration'

import './Registration.css'

// Mejoras · B9 — El capitán arma su roster, envía y ve cómo va su
// inscripción (maquetas "Capitán: jugadores" y "Capitán: estado").
// La llave viene en el # del enlace o en este celular.

const REFRESH_MS = 30000

function pickSession(leagueId: number | string | undefined, hash: string): RegSession | null {
  const fromHash = sessionFromHash(hash)
  if (fromHash) return fromHash
  return leagueId ? loadRegSessions(leagueId)[0] || null : null
}

function fmtDate(iso: string | null) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

function RegistrationStatus() {
  const { league } = useLeague()
  const location = useLocation()
  const toast = useToast()
  const confirm = useConfirm()
  const leagueId = league?.id
  const slug = league?.slug

  const session = pickSession(leagueId, location.hash)
  const sessionId = session?.id
  const sessionToken = session?.token

  const [reg, setReg] = useState<Registration | null>(null)
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState<PlayerDraft | null>(null)
  const [savingPlayer, setSavingPlayer] = useState(false)
  const [playerError, setPlayerError] = useState('')
  const [editingTeam, setEditingTeam] = useState(false)
  const [team, setTeam] = useState({ team_name: '', captain_name: '', captain_phone: '', captain_email: '' })
  const [teamError, setTeamError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const reload = useCallback(async () => {
    if (!sessionId || !sessionToken) return
    try {
      const data = await getRegistration({ id: sessionId, token: sessionToken })
      setReg(data)
      setLoadError('')
    } catch (err) {
      setLoadError((err as Error).message)
    }
  }, [sessionId, sessionToken])

  // Guarda la llave en este celular la primera vez que se abre el enlace.
  useEffect(() => {
    if (leagueId && sessionId && sessionToken) saveRegSession(leagueId, { id: sessionId, token: sessionToken })
  }, [leagueId, sessionId, sessionToken])

  useEffect(() => {
    let alive = true
    async function load() {
      if (alive) await reload()
    }
    load()
    return () => { alive = false }
  }, [reload])

  // Mientras se arma el roster, los jugadores que se registran solos van apareciendo.
  useEffect(() => {
    if (!reg || !isEditable(reg.status)) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload() }, REFRESH_MS)
    return () => clearInterval(t)
  }, [reg, reload])

  if (!league) return null

  if (!session) {
    return (
      <div className="rg-container">
        <header className="rg-head"><h1 className="rg-title">Tu inscripción</h1></header>
        <div className="rg-card">
          <p className="rg-help">No encontramos una inscripción en este celular. Abre el enlace que guardaste al inscribirte, o inscribe a tu equipo.</p>
          <Button to={`/${slug}/inscripcion`}>Inscribir a mi equipo</Button>
        </div>
      </div>
    )
  }
  if (!reg && !loadError) return <Loader show />
  if (!reg) {
    return (
      <div className="rg-container">
        <header className="rg-head"><h1 className="rg-title">Tu inscripción</h1></header>
        <p className="rg-empty" role="alert">{loadError}</p>
        <Button variant="ghost" to={`/${slug}/inscripcion`}>Ir a la inscripción</Button>
      </div>
    )
  }

  const s = session
  const fields = fieldsOf(reg.fields)
  const editable = isEditable(reg.status)
  const dups = duplicateNumbers(reg.players)
  const dupNumbers = new Set(dups.map(d => d.number))
  const count = reg.players.length
  const short = Math.max(0, reg.min_players - count)
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const joinUrl = `${origin}/${slug}/unirme/${reg.join_code}`
  const myUrl = `${origin}/${slug}/inscripcion/mi${sessionHash(s)}`
  const step: 0 | 1 | 2 = reg.status === 'draft' ? 1 : 2
  const takenForDraft = reg.players.filter(p => p.id !== draft?.id && p.number != null).map(p => p.number as number)

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${label} copiado`)
    } catch {
      toast.error('No se pudo copiar; mantén presionado el enlace para copiarlo')
    }
  }

  async function savePlayer(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    try {
      setSavingPlayer(true)
      setPlayerError('')
      setReg(await saveRegistrationPlayer(s, toPlayerPayload(draft)))
      setDraft(draft.id ? null : { ...EMPTY_PLAYER })
      toast.success(draft.id ? 'Jugador actualizado' : `${draft.name.trim()} agregado`)
    } catch (err) {
      setPlayerError((err as Error).message)
    } finally {
      setSavingPlayer(false)
    }
  }

  async function removePlayer(id: string, name: string) {
    const ok = await confirm({ title: `¿Quitar a ${name}?`, message: 'Sale del roster de la inscripción.', confirmLabel: 'Quitar', danger: true })
    if (!ok) return
    try {
      setReg(await removeRegistrationPlayer(s, id))
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  function startEditTeam() {
    if (!reg) return
    setTeam({ team_name: reg.team_name, captain_name: reg.captain_name, captain_phone: reg.captain_phone || '', captain_email: reg.captain_email || '' })
    setTeamError('')
    setEditingTeam(true)
  }

  async function saveTeam(e: FormEvent) {
    e.preventDefault()
    if (!reg) return
    try {
      setTeamError('')
      setReg(await updateRegistration(s, { ...team, primary_color: reg.primary_color, secondary_color: reg.secondary_color }))
      setEditingTeam(false)
      toast.success('Datos guardados')
    } catch (err) {
      setTeamError((err as Error).message)
    }
  }

  async function submit() {
    try {
      setSubmitting(true)
      setSubmitError('')
      const next = await submitRegistration(s)
      setReg(next)
      toast.success(next.status === 'waitlist' ? 'Quedaste en lista de espera' : 'Inscripción enviada')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setSubmitError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  const share = () => {
    const text = `Regístrate en ${reg.team_name} (${reg.category_name}) para la ${reg.season_name}: ${joinUrl}`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }

  const timeline: { title: string; sub: string; state: 'done' | 'now' | 'next' | 'bad' }[] = [
    { title: 'Enviada', sub: reg.submitted_at ? fmtDate(reg.submitted_at) : 'Falta enviarla', state: reg.submitted_at ? 'done' : 'now' },
    reg.status === 'waitlist'
      ? { title: 'Lista de espera', sub: 'La categoría está llena; te avisan si se abre un lugar', state: 'now' }
      : { title: 'En revisión', sub: 'La liga revisa equipo y roster', state: reg.status === 'pending' ? 'now' : reg.submitted_at ? 'done' : 'next' },
    ...(reg.status === 'changes' ? [{ title: 'Cambios pedidos', sub: fmtDate(reg.decided_at), state: 'now' as const }] : []),
    reg.status === 'rejected'
      ? { title: 'Rechazada', sub: fmtDate(reg.decided_at), state: 'bad' }
      : { title: 'Aprobada', sub: reg.status === 'approved' ? fmtDate(reg.decided_at) : 'Se crea tu equipo en la liga', state: reg.status === 'approved' ? 'done' : 'next' }
  ]

  return (
    <div className="rg-container">
      <header className="rg-head">
        <span className="rg-eyebrow">{reg.league_name} · {reg.season_name}</span>
        <h1 className="rg-title">{reg.status === 'draft' ? '¿Quién juega?' : 'Tu inscripción'}</h1>
      </header>
      {reg.status === 'draft' && <Steps current={step} />}

      <div className="rg-team-badge">
        <TeamLogo name={reg.team_name} color={reg.primary_color} color2={reg.secondary_color} />
        <div style={{ flex: 1 }}>
          <b>{reg.team_name}</b>
          <span>{reg.category_name} · Capitán: {reg.captain_name}</span>
        </div>
        <StatusPill status={reg.status} />
      </div>

      {reg.status === 'changes' && (
        <section className="rg-alert rg-alert--changes">
          <b><RegIcon name="edit" />La liga te pidió cambios</b>
          {reg.admin_message && <p>“{reg.admin_message}”</p>}
          <p>Haz los cambios aquí abajo y vuelve a enviarla.</p>
        </section>
      )}
      {reg.status === 'approved' && (
        <section className="rg-alert rg-alert--approved">
          <b><RegIcon name="check" />¡Tu equipo quedó inscrito!</b>
          <p>Ya aparece en la liga. Si dejaste tu correo, la liga te puede dar acceso para manejar el roster.</p>
          {reg.team_id && <Button to={`/${slug}/equipos/${reg.team_id}`} arrow>Ver mi equipo</Button>}
        </section>
      )}
      {reg.status === 'rejected' && (
        <section className="rg-alert rg-alert--rejected">
          <b><RegIcon name="x" />La liga no aprobó la inscripción</b>
          {reg.admin_message && <p>“{reg.admin_message}”</p>}
        </section>
      )}
      {reg.status === 'waitlist' && (
        <section className="rg-alert rg-alert--waitlist">
          <b><RegIcon name="clock" />Estás en lista de espera</b>
          <p>{reg.admin_message ? `“${reg.admin_message}”` : `${reg.category_name} ya está llena. Si se abre un lugar, la liga revisa tu inscripción.`}</p>
        </section>
      )}

      {editable && reg.self_join && (
        <section className="rg-share">
          <b>Que cada jugador se registre solo</b>
          <p>Pasa este enlace al grupo del equipo. Cada quien pone su nombre{fields.number ? ', número' : ''}{fields.position ? ' y posición' : ''}.</p>
          <code>{joinUrl}</code>
          <div className="rg-share-actions">
            <Button className="rg-wa" icon={<RegIcon name="share" />} onClick={share}>Compartir por WhatsApp</Button>
            <Button variant="light" icon={<RegIcon name="copy" />} onClick={() => copy(joinUrl, 'Enlace')}>Copiar</Button>
          </div>
        </section>
      )}

      <section className="rg-card" aria-labelledby="rg-roster-title">
        <div className="rg-roster-head">
          <b id="rg-roster-title">Roster · {count}{short > 0 ? ` de ${reg.min_players} mínimo` : ` de ${reg.max_players} máximo`}</b>
          {editable && <Button variant="ghost" size="sm" icon={<RegIcon name="refresh" />} onClick={reload}>Actualizar</Button>}
        </div>
        {dups.length > 0 && (
          <div className="rg-warn">
            <b><RegIcon name="warn" />Números repetidos</b>
            <ul>{dups.map(d => <li key={d.number}>#{d.number}: {d.names.join(', ')}</li>)}</ul>
          </div>
        )}
        {count === 0 ? (
          <p className="rg-empty">Todavía no hay jugadores.</p>
        ) : (
          <ul className="rg-roster">
            {reg.players.map(p => (
              <li key={p.id}>
                <span className="rg-num">{p.number ?? '–'}</span>
                <span className="rg-pname">
                  <span>{p.name}</span>
                  <span className={p.number != null && dupNumbers.has(p.number) ? 'is-warn' : ''}>
                    {[p.position, p.is_captain ? 'Capitán' : p.self_registered ? 'Se registró solo' : null].filter(Boolean).join(' · ') || ' '}
                  </span>
                </span>
                {editable && (
                  <>
                    <Button variant="ghost" size="sm" iconOnly aria-label={`Editar a ${p.name}`} icon={<RegIcon name="edit" />} onClick={() => { setPlayerError(''); setDraft(draftFromPlayer(p)) }} />
                    {!p.is_captain && <Button variant="ghost" size="sm" iconOnly aria-label={`Quitar a ${p.name}`} icon={<RegIcon name="trash" />} onClick={() => removePlayer(p.id, p.name)} />}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {editable && (draft ? (
          <form className="rg-form rg-card" onSubmit={savePlayer} noValidate>
            <h3 className="rg-h2">{draft.id ? 'Editar jugador' : 'Agregar jugador'}</h3>
            <PlayerFields value={draft} onChange={setDraft} fields={fields} takenNumbers={takenForDraft} autoFocus />
            {playerError && <p className="fs-field-error" role="alert">{playerError}</p>}
            <div className="rg-actions">
              <Button type="submit" disabled={savingPlayer}>{savingPlayer ? 'Guardando…' : draft.id ? 'Guardar' : 'Agregar'}</Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>Cerrar</Button>
            </div>
          </form>
        ) : (
          count < reg.max_players && <Button variant="ghost" block icon={<RegIcon name="plus" />} onClick={() => { setPlayerError(''); setDraft({ ...EMPTY_PLAYER }) }}>Agregar jugador a mano</Button>
        ))}
      </section>

      {editable && (
        <section className="rg-card">
          <div className="rg-roster-head">
            <b>Datos del equipo y contacto</b>
            {!editingTeam && <Button variant="ghost" size="sm" icon={<RegIcon name="edit" />} onClick={startEditTeam}>Editar</Button>}
          </div>
          {editingTeam ? (
            <form className="rg-form" onSubmit={saveTeam} noValidate>
              <Field label="Nombre del equipo" value={team.team_name} onChange={e => setTeam({ ...team, team_name: e.target.value })} maxLength={40} />
              <Field label="Tu nombre" value={team.captain_name} onChange={e => setTeam({ ...team, captain_name: e.target.value })} maxLength={60} />
              <div className="rg-row">
                <Field label="Teléfono" type="tel" value={team.captain_phone} onChange={e => setTeam({ ...team, captain_phone: e.target.value })} maxLength={30} />
                <Field label="Correo" type="email" value={team.captain_email} onChange={e => setTeam({ ...team, captain_email: e.target.value })} maxLength={120} />
              </div>
              {teamError && <p className="fs-field-error" role="alert">{teamError}</p>}
              <div className="rg-actions">
                <Button type="submit">Guardar</Button>
                <Button variant="ghost" onClick={() => setEditingTeam(false)}>Cancelar</Button>
              </div>
            </form>
          ) : (
            <p className="rg-help">{[reg.captain_phone, reg.captain_email].filter(Boolean).join(' · ')}</p>
          )}
        </section>
      )}

      {reg.status !== 'draft' && (
        <section className="rg-card" aria-label="Cómo va tu inscripción">
          <ol className="rg-timeline">
            {timeline.map(t => (
              <li key={t.title} className={`is-${t.state}`}>
                <span className="rg-dot">{t.state === 'done' && <RegIcon name="check" size={12} />}{t.state === 'bad' && <RegIcon name="x" size={12} />}</span>
                <div><b>{t.title}</b><span>{t.sub}</span></div>
              </li>
            ))}
          </ol>
        </section>
      )}


      <section className="rg-card">
        <b>Guarda tu enlace</b>
        <p className="rg-help">Con él ves cómo va tu inscripción y editas el roster desde cualquier celular. No lo compartas con el equipo: para ellos es el otro enlace.</p>
        <div className="rg-actions">
          <Button variant="ghost" size="sm" icon={<RegIcon name="link" />} onClick={() => copy(myUrl, 'Tu enlace')}>Copiar mi enlace</Button>
        </div>
      </section>

      {(reg.status === 'draft' || reg.status === 'changes') && (
        <div className="rg-sticky">
          {short > 0 && <p className="rg-help" style={{ marginBottom: 8 }}>Faltan {short} jugador{short === 1 ? '' : 'es'} para el mínimo de {reg.min_players}.</p>}
          {submitError && <p className="fs-field-error" role="alert" style={{ marginBottom: 8 }}>{submitError}</p>}
          <Button block size="lg" disabled={submitting || short > 0} onClick={submit} arrow>
            {submitting ? 'Enviando…' : reg.status === 'changes' ? 'Reenviar a la liga' : 'Enviar a la liga'}
          </Button>
        </div>
      )}

      <p className="rg-help"><Link to={`/${slug}/inscripcion`}>Inscribir otro equipo</Link></p>
    </div>
  )
}

export default RegistrationStatus
