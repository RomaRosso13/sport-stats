import { useCallback, useEffect, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'

import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import CreateUserModal from '../../components/Admin/CreateUserModal'
import RegistrationSettings from '../../components/Admin/RegistrationSettings'
import type { CategoryReg, SeasonReg } from '../../components/Admin/RegistrationSettings'
import { PaidPill, RegIcon, StatusPill, TeamLogo } from '../../components/registration/RegParts'
import Loader from '../../components/common/Loader'
import { Button, Field, Modal, Segmented } from '../../components/ui'

import { useLeague } from '../../context/LeagueContext'
import { useSeason } from '../../context/SeasonContext'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { useUndo } from '../../context/UndoContext'

import { getCategoriesBySeasonId } from '../../services/category.service'
import { getTeamsByCategoryIds } from '../../services/team.service'
import {
  approveRegistration, deleteRegistration, getRegistrations, getSeasonRegistration, setRegistrationPaid, setRegistrationStatus,
  undoApproveRegistration
} from '../../services/registration.service'
import { trackAction } from '../../libs/tracker'
import { duplicateNumbers, fieldsOf, playersElsewhere, shortDate, similarTeams, whenLabel } from '../../utils/registration'
import type { RegStatus, Registration } from '../../utils/registration'

import '../Registration.css'
import './RegistrationsPage.css'

// Mejoras · B9 — Inscripciones (maquetas "Admin: inscripciones", "Admin:
// revisar un equipo" y "Admin: ajustes de inscripción").

type Team = { id: number; name: string; category_id: number; active?: boolean | null; Player?: { name: string }[] }
type Tab = 'revisar' | 'espera' | 'aprobados' | 'rechazados' | 'borradores'
type Ask = { reg: Registration; status: 'changes' | 'rejected' | 'waitlist' }

const TAB_STATUS: Record<Tab, RegStatus[]> = {
  revisar: ['pending', 'changes'],
  espera: ['waitlist'],
  aprobados: ['approved'],
  rechazados: ['rejected'],
  borradores: ['draft']
}

const ASK_COPY: Record<Ask['status'], { title: string; label: string; placeholder: string; cta: string }> = {
  changes: { title: 'Pedir cambios', label: 'Qué tiene que cambiar', placeholder: 'Ej. Hay dos jugadores con el #12, cambien uno.', cta: 'Pedir cambios' },
  rejected: { title: 'Rechazar inscripción', label: 'Motivo (lo verá el capitán)', placeholder: 'Ej. La categoría es solo para menores de 17.', cta: 'Rechazar' },
  waitlist: { title: 'Pasar a lista de espera', label: 'Mensaje para el capitán (opcional)', placeholder: 'Ej. Si se abre un lugar te avisamos.', cta: 'Pasar a lista de espera' }
}

function RegistrationsPage() {
  const { league } = useLeague()
  const { season } = useSeason()
  const toast = useToast()
  const confirm = useConfirm()
  const undo = useUndo()
  const [params, setParams] = useSearchParams()

  const seasonId = season?.id
  const slug = league?.slug
  const view = params.get('vista') === 'ajustes' ? 'ajustes' : 'lista'
  const selectedId = params.get('id')

  const [settings, setSettings] = useState<SeasonReg | null>(null)
  const [categories, setCategories] = useState<CategoryReg[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [regs, setRegs] = useState<Registration[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState<Tab>('revisar')
  const [now, setNow] = useState(0)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [askText, setAskText] = useState('')
  const [makeCoach, setMakeCoach] = useState(true)
  const [coachFor, setCoachFor] = useState<Registration | null>(null)

  const load = useCallback(async () => {
    if (!seasonId) return
    try {
      const [s, cats, list] = await Promise.all([getSeasonRegistration(seasonId), getCategoriesBySeasonId(seasonId), getRegistrations(seasonId)])
      const catList = (cats || []) as CategoryReg[]
      const teamList = catList.length ? ((await getTeamsByCategoryIds(catList.map(c => c.id))) || []) as Team[] : []
      setSettings(s)
      setCategories(catList)
      setTeams(teamList)
      setRegs(list)
      setNow(Date.now())
      setLoadError('')
    } catch (err) {
      setLoadError((err as Error).message)
      setRegs([])
    }
  }, [seasonId])

  useEffect(() => {
    async function run() { await load() }
    run()
  }, [load])

  if (!league || !season) return null

  const taken: Record<number, number> = {}
  for (const t of teams) if (t.active !== false) taken[t.category_id] = (taken[t.category_id] || 0) + 1

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) { if (v == null) p.delete(k); else p.set(k, v) }
    setParams(p)
    window.scrollTo({ top: 0 })
  }

  const replaceReg = (next: Registration) => setRegs(prev => (prev || []).map(r => (r.id === next.id ? next : r)))

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const publicUrl = `${origin}/${slug}/inscripcion`
  const isOpen = !!settings?.registration_open && (!settings.registration_closes || settings.registration_closes >= new Date(now || 0).toISOString().slice(0, 10))

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl)
      toast.success('Enlace copiado')
    } catch {
      toast.error('No se pudo copiar el enlace')
    }
  }
  const shareLink = () => {
    const text = `¡Inscripciones abiertas en ${league?.name} (${season?.name})! Inscribe a tu equipo aquí: ${publicUrl}`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }

  // ---------- Acciones de revisión ----------
  async function approve(reg: Registration) {
    try {
      setBusy(true)
      const next: Registration = await approveRegistration(reg.id)
      replaceReg(next)
      trackAction('registrations')
      const coach = makeCoach && !!reg.captain_email
      undo.done({
        title: `${reg.team_name} quedó inscrito`,
        detail: `${reg.players.length} jugadores en ${reg.category_name}`,
        icon: 'check',
        seconds: 10,
        doneTitle: 'Listo, la inscripción volvió a revisión',
        revert: async () => {
          const back: Registration = await undoApproveRegistration(reg.id)
          replaceReg(back)
          await load()
        }
      })
      await load()
      if (coach) setCoachFor(next)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function openAsk(reg: Registration, status: Ask['status']) {
    setAskText(status === 'changes' ? suggestion(reg) : '')
    setAsk({ reg, status })
  }

  async function sendAsk(e: FormEvent) {
    e.preventDefault()
    if (!ask) return
    if (ask.status !== 'waitlist' && !askText.trim()) return
    try {
      setBusy(true)
      replaceReg(await setRegistrationStatus(ask.reg.id, ask.status, askText.trim() || null))
      toast.success(ask.status === 'changes' ? 'Le pediste cambios al capitán' : ask.status === 'rejected' ? 'Inscripción rechazada' : 'Quedó en lista de espera')
      setAsk(null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function backToReview(reg: Registration) {
    try {
      setBusy(true)
      replaceReg(await setRegistrationStatus(reg.id, 'pending', null))
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function togglePaid(reg: Registration, paid: boolean) {
    if (reg.paid === paid) return
    replaceReg({ ...reg, paid })
    try {
      replaceReg(await setRegistrationPaid(reg.id, paid))
    } catch (err) {
      replaceReg(reg)
      toast.error((err as Error).message)
    }
  }

  async function remove(reg: Registration) {
    const ok = await confirm({ title: `¿Borrar la inscripción de ${reg.team_name}?`, message: 'Se borra con su roster. El enlace del capitán deja de funcionar.', confirmLabel: 'Borrar', danger: true })
    if (!ok) return
    undo.remove({
      title: `Inscripción de ${reg.team_name} borrada`,
      icon: 'delete',
      hide: () => { setRegs(prev => (prev || []).filter(r => r.id !== reg.id)); go({ id: null }) },
      restore: () => setRegs(prev => [...(prev || []), reg]),
      commit: () => deleteRegistration(reg.id),
      failMessage: 'No se pudo borrar la inscripción'
    })
  }

  // ---------- Avisos ----------
  function warningsFor(reg: Registration) {
    const out: string[] = []
    const sameCat = teams.filter(t => t.category_id === reg.category_id && t.id !== reg.team_id)
    const others = [
      ...sameCat.map(t => ({ id: `t${t.id}`, name: t.name })),
      ...(regs || []).filter(r => r.id !== reg.id && r.category_id === reg.category_id && r.status !== 'rejected' && r.status !== 'approved').map(r => ({ id: r.id, name: r.team_name }))
    ]
    const similar = similarTeams(reg.team_name, others)
    if (similar.length) out.push(`El nombre se parece a ${similar.map(s => `“${s.name}”`).join(', ')} en esta categoría.`)
    for (const d of duplicateNumbers(reg.players)) out.push(`Número ${d.number} repetido: ${d.names.join(', ')}.`)
    if (reg.status !== 'approved') {
      for (const p of playersElsewhere(reg.players, sameCat.map(t => ({ teamName: t.name, players: t.Player || [] })))) {
        out.push(`${p.name} ya está en “${p.teamName}” en esta categoría.`)
      }
    }
    if (reg.players.length < reg.min_players) out.push(`El roster tiene ${reg.players.length} jugadores; el mínimo es ${reg.min_players}.`)
    return out
  }

  function suggestion(reg: Registration) {
    const dups = duplicateNumbers(reg.players)
    return dups.length ? `Hay números repetidos (${dups.map(d => `#${d.number}`).join(', ')}), cámbienlos por favor.` : ''
  }

  // ---------- Render ----------
  if (!regs && !loadError) return <Loader show />

  const list = regs || []
  const counts = Object.fromEntries((Object.keys(TAB_STATUS) as Tab[]).map(k => [k, list.filter(r => TAB_STATUS[k].includes(r.status)).length])) as Record<Tab, number>
  const shown = list.filter(r => TAB_STATUS[tab].includes(r.status))
  const selected = selectedId ? list.find(r => r.id === selectedId) || null : null

  const header = (
    <AdminPageHeader
      title="Inscripciones"
      eyebrow="Equipos"
      actions={view === 'lista' && !selected ? <Button variant="ghost" icon={<RegIcon name="edit" />} onClick={() => go({ vista: 'ajustes', id: null })}>Ajustes de inscripción</Button> : undefined}
    />
  )

  if (view === 'ajustes' && settings) {
    return (
      <div className="ins-page">
        {header}
        <RegistrationSettings
          key={`${settings.id}-${categories.length}`}
          season={settings}
          categories={categories}
          taken={taken}
          onCancel={() => go({ vista: null })}
          onSaved={async () => { await load(); go({ vista: null }) }}
        />
      </div>
    )
  }

  if (selected) {
    const reg = selected
    const warns = warningsFor(reg)
    const f = fieldsOf(reg.fields)
    const canDecide = reg.status !== 'approved' && reg.status !== 'draft'
    return (
      <div className="ins-page">
        <button type="button" className="ins-back" onClick={() => go({ id: null })}><span aria-hidden="true">←</span> Inscripciones</button>
        <header className="ins-detail-head">
          <TeamLogo name={reg.team_name} color={reg.primary_color} color2={reg.secondary_color} size={64} />
          <div>
            <span className="ins-lbl">{reg.category_name} · {reg.submitted_at ? `llegó ${whenLabel(reg.submitted_at, now)}` : 'sin enviar'}</span>
            <h1 className="ins-h1">{reg.team_name}</h1>
          </div>
          <StatusPill status={reg.status} />
        </header>

        <div className="ins-detail">
          <div className="ins-col">
            {warns.length > 0 && reg.status !== 'approved' && (
              <div className="rg-warn">
                <b><RegIcon name="warn" />Revisa antes de aprobar</b>
                <ul>{warns.map(w => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
            {reg.admin_message && (reg.status === 'changes' || reg.status === 'rejected' || reg.status === 'waitlist') && (
              <p className="ins-note">Tu mensaje al capitán: “{reg.admin_message}”</p>
            )}
            <section className="ins-card">
              <div className="ins-card-head"><h2>Roster · {reg.players.length} jugador{reg.players.length === 1 ? '' : 'es'}</h2></div>
              {reg.players.length === 0 ? <p className="ins-muted">Sin jugadores todavía.</p> : (
                <div className="ins-scroll">
                  <table className="ins-t">
                    <thead>
                      <tr>
                        <th scope="col">Núm.</th><th scope="col">Jugador</th>{f.position && <th scope="col">Posición</th>}
                        {f.birthdate && <th scope="col">Nacimiento</th>}{f.phone && <th scope="col">Teléfono</th>}<th scope="col">Cómo llegó</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reg.players.map(p => (
                        <tr key={p.id}>
                          <td className="ins-num">{p.number ?? '–'}</td>
                          <th scope="row">{p.name}{p.is_captain && <span className="ins-tag">Capitán</span>}</th>
                          {f.position && <td>{p.position || '–'}</td>}
                          {f.birthdate && <td>{p.birthdate ? shortDate(p.birthdate) + ' ' + p.birthdate.slice(0, 4) : '–'}</td>}
                          {f.phone && <td>{p.phone || '–'}</td>}
                          <td className="ins-muted">{p.is_captain ? 'Capitán' : p.self_registered ? 'Se registró solo' : 'Lo capturó el capitán'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <div className="ins-col">
            <section className="ins-card">
              <div className="ins-card-head"><h2>Capitán</h2></div>
              <div className="ins-contact">
                <b>{reg.captain_name}</b>
                {reg.captain_phone && <a href={`tel:${reg.captain_phone}`}>{reg.captain_phone}</a>}
                {reg.captain_email && <a href={`mailto:${reg.captain_email}`}>{reg.captain_email}</a>}
                {reg.rules_accepted_at && <span className="ins-muted">Aceptó el reglamento el {new Date(reg.rules_accepted_at).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
              </div>
              {reg.status !== 'approved' && (reg.captain_email ? (
                <label className="rg-check">
                  <input type="checkbox" checked={makeCoach} onChange={e => setMakeCoach(e.target.checked)} />
                  <span>Hacerlo coach del equipo al aprobar<br /><span className="ins-muted">Crearás su cuenta con una contraseña temporal.</span></span>
                </label>
              ) : <p className="ins-muted">No dejó correo; si quieres hacerlo coach, pídeselo.</p>)}
              {reg.status === 'approved' && reg.team_id && reg.captain_email && (
                <Button variant="ghost" size="sm" icon={<RegIcon name="user" />} onClick={() => setCoachFor(reg)}>Crear su cuenta de coach</Button>
              )}
            </section>

            <section className="ins-card">
              <div className="ins-card-head"><h2>Pago</h2></div>
              <Segmented
                label="Estado del pago"
                value={reg.paid ? 'pagado' : 'pendiente'}
                onChange={v => togglePaid(reg, v === 'pagado')}
                options={[{ value: 'pendiente', label: 'Pendiente' }, { value: 'pagado', label: 'Pagado' }]}
              />
              <span className="ins-muted">Lo marcas tú. Los cobros en línea llegarán después.</span>
            </section>

            <section className="ins-card">
              <div className="ins-card-head"><h2>Decisión</h2></div>
              {reg.status === 'draft' && <p className="ins-muted">El capitán todavía no la envía. Puedes esperar o borrarla.</p>}
              {canDecide && (
                <>
                  <Button block className="ins-ok" icon={<RegIcon name="check" />} disabled={busy} onClick={() => approve(reg)}>Aprobar y crear equipo</Button>
                  {reg.status !== 'changes' && <Button block variant="ghost" icon={<RegIcon name="edit" />} disabled={busy} onClick={() => openAsk(reg, 'changes')}>Pedir cambios</Button>}
                  {reg.status === 'waitlist'
                    ? <Button block variant="ghost" disabled={busy} onClick={() => backToReview(reg)}>Pasar a revisión</Button>
                    : reg.status !== 'rejected' && <Button block variant="ghost" icon={<RegIcon name="clock" />} disabled={busy} onClick={() => openAsk(reg, 'waitlist')}>Lista de espera</Button>}
                  {reg.status !== 'rejected' && <Button block variant="danger" icon={<RegIcon name="x" />} disabled={busy} onClick={() => openAsk(reg, 'rejected')}>Rechazar</Button>}
                </>
              )}
              {reg.status === 'approved' && reg.team_id && (
                <Button block variant="ghost" to={`/${slug}/equipos/${reg.team_id}`} arrow>Ver el equipo</Button>
              )}
              {(reg.status === 'draft' || reg.status === 'rejected') && (
                <Button block variant="ghost" icon={<RegIcon name="trash" />} onClick={() => remove(reg)}>Borrar inscripción</Button>
              )}
              {canDecide && <span className="ins-muted">Al aprobar se crean el equipo y sus jugadores. Tienes 10 s para deshacer.</span>}
            </section>
          </div>
        </div>

        {ask && (
          <Modal
            onClose={() => setAsk(null)}
            title={ASK_COPY[ask.status].title}
            eyebrow={ask.reg.team_name}
            onSubmit={sendAsk}
            busy={busy}
            footer={<>
              <Button variant="ghost" onClick={() => setAsk(null)}>Cancelar</Button>
              <Button type="submit" variant={ask.status === 'rejected' ? 'danger' : 'solid'} disabled={busy || (ask.status !== 'waitlist' && !askText.trim())}>{ASK_COPY[ask.status].cta}</Button>
            </>}
          >
            <Field as="textarea" label={ASK_COPY[ask.status].label} rows={4} value={askText} onChange={e => setAskText(e.target.value)} maxLength={500} placeholder={ASK_COPY[ask.status].placeholder} hint="El capitán lo ve en su enlace de inscripción." />
          </Modal>
        )}
        {coachFor && (
          <CreateUserModal
            leagueId={league.id}
            initial={{ name: coachFor.captain_name, email: coachFor.captain_email, role: 'Coach', teamIds: coachFor.team_id ? [coachFor.team_id] : [] }}
            onClose={() => setCoachFor(null)}
            onCreated={() => toast.success(`${coachFor.captain_name} ya es coach de ${coachFor.team_name}`)}
          />
        )}
      </div>
    )
  }

  const tabs: { value: Tab; label: string }[] = [
    { value: 'revisar', label: `Por revisar · ${counts.revisar}` },
    { value: 'espera', label: `Lista de espera · ${counts.espera}` },
    { value: 'aprobados', label: `Aprobados · ${counts.aprobados}` },
    { value: 'rechazados', label: `Rechazados · ${counts.rechazados}` },
    ...(counts.borradores ? [{ value: 'borradores' as const, label: `Sin enviar · ${counts.borradores}` }] : [])
  ]
  const enabledCats = categories.filter(c => c.registration_enabled !== false)

  return (
    <div className="ins-page">
      {header}
      {loadError && <p className="fs-field-error" role="alert">{loadError}</p>}

      <section className={`ins-band${isOpen ? '' : ' is-closed'}`}>
        <div>
          <span className="ins-band-state"><i aria-hidden="true" />{isOpen ? `Abiertas${settings?.registration_closes ? ` · cierran el ${shortDate(settings.registration_closes)}` : ''}` : 'Cerradas'}</span>
          <b>{isOpen ? 'Comparte este enlace con los capitanes' : 'Abre las inscripciones para recibir equipos'}</b>
          {isOpen && <span className="ins-band-url"><RegIcon name="link" />{publicUrl.replace(/^https?:\/\//, '')}</span>}
        </div>
        <div className="ins-band-actions">
          {isOpen ? (
            <>
              <Button variant="light" icon={<RegIcon name="copy" />} onClick={copyLink}>Copiar enlace</Button>
              <Button className="rg-wa" icon={<RegIcon name="share" />} onClick={shareLink}>Compartir</Button>
            </>
          ) : (
            <Button variant="light" onClick={() => go({ vista: 'ajustes' })} arrow>Abrir inscripciones</Button>
          )}
        </div>
      </section>

      {enabledCats.length > 0 && (
        <div className="ins-cats">
          {enabledCats.map(c => {
            const t = taken[c.id] || 0
            const slots = c.registration_slots ?? null
            const full = slots != null && t >= slots
            const pend = list.filter(r => r.category_id === c.id && (r.status === 'pending' || r.status === 'changes')).length
            const wait = list.filter(r => r.category_id === c.id && r.status === 'waitlist').length
            return (
              <div key={c.id} className="ins-cat">
                <div className="ins-cat-top"><b>{c.type}</b><span><strong>{t}</strong>{slots != null ? ` / ${slots}` : ' equipos'}</span></div>
                {slots != null && <span className="ins-bar" aria-hidden="true"><span className={full ? 'is-full' : ''} style={{ width: `${Math.min(100, (t / slots) * 100)}%` } as CSSProperties} /></span>}
                <span className={full ? 'ins-cat-full' : 'ins-muted'}>
                  {full ? `Llena · ${wait} en espera` : `${slots != null ? `${slots - t} lugares · ` : ''}${pend} por revisar`}
                </span>
              </div>
            )
          })}
        </div>
      )}

      <section className="ins-card">
        <div className="ins-card-head ins-card-head--wrap">
          <h2>Solicitudes</h2>
          <Segmented label="Filtrar solicitudes" value={tab} onChange={setTab} options={tabs} className="ins-tabs" />
        </div>
        {shown.length === 0 ? (
          <p className="ins-muted">{list.length === 0 ? (isOpen ? 'Todavía no llega ninguna. Comparte el enlace con los capitanes.' : 'No hay inscripciones en esta temporada.') : 'No hay solicitudes aquí.'}</p>
        ) : (
          <div className="ins-scroll">
            <table className="ins-t ins-t--list">
              <thead><tr><th scope="col">Equipo</th><th scope="col">Categoría</th><th scope="col">Capitán</th><th scope="col">Roster</th><th scope="col">Estado</th><th scope="col">Pago</th><th scope="col">Llegó</th></tr></thead>
              <tbody>
                {shown.map(r => {
                  const w = r.status === 'approved' ? [] : warningsFor(r)
                  return (
                    <tr key={r.id}>
                      <th scope="row">
                        <button type="button" className="ins-rowlink" onClick={() => go({ id: r.id })}>
                          <span>{r.team_name}</span>
                          {w.length > 0 && <small className="ins-warnline"><RegIcon name="warn" size={13} />{w[0]}{w.length > 1 ? ` (+${w.length - 1})` : ''}</small>}
                          {w.length === 0 && r.status === 'changes' && r.admin_message && <small className="ins-muted">{r.admin_message}</small>}
                        </button>
                      </th>
                      <td>{r.category_name}</td>
                      <td>{r.captain_name}</td>
                      <td>{r.players.length} jugador{r.players.length === 1 ? '' : 'es'}</td>
                      <td><StatusPill status={r.status} /></td>
                      <td><PaidPill paid={r.paid} /></td>
                      <td className="ins-muted">{whenLabel(r.submitted_at || r.created_at, now)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default RegistrationsPage
