import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import Loader from '../components/common/Loader'
import { Button, Field, Toggle } from '../components/ui'
import { RegIcon, StatusPill, Steps } from '../components/registration/RegParts'

import { useLeague } from '../context/LeagueContext'
import { createRegistration, getRegistration, getRegistrationInfo } from '../services/registration.service'
import { fieldsOf, isFull, loadRegSessions, POSITIONS, saveRegSession, sessionHash, shortDate, spotsLabel } from '../utils/registration'
import type { RegInfo, RegSession, Registration as Reg } from '../utils/registration'

import './Registration.css'

// Mejoras · B9 — Inscripción en línea, paso 1 (maqueta "Capitán: equipo").
// El capitán no necesita cuenta: al crear la inscripción recibe una llave
// que se guarda en este celular y en su enlace personal.

type Mine = { session: RegSession; reg: Reg }

function Registration() {
  const { league } = useLeague()
  const navigate = useNavigate()
  const leagueId = league?.id
  const slug = league?.slug

  const [info, setInfo] = useState<RegInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  const [mine, setMine] = useState<Mine[]>([])

  const [teamName, setTeamName] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [color1, setColor1] = useState('#0E0E10')
  const [color2, setColor2] = useState('#FFFFFF')
  const [useColors, setUseColors] = useState(false)
  const [captain, setCaptain] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [plays, setPlays] = useState(true)
  const [number, setNumber] = useState('')
  const [position, setPosition] = useState('')
  const [accept, setAccept] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!leagueId) return
    let alive = true
    async function load() {
      try {
        const data = await getRegistrationInfo(leagueId)
        if (alive) setInfo(data)
      } catch (err) {
        if (alive) setLoadError((err as Error).message)
      }
    }
    load()
    return () => { alive = false }
  }, [leagueId])

  // Inscripciones que ya se hicieron desde este celular.
  useEffect(() => {
    if (!leagueId) return
    let alive = true
    async function load() {
      const sessions = loadRegSessions(leagueId)
      const found: Mine[] = []
      for (const session of sessions) {
        try {
          const reg = await getRegistration(session)
          if (reg) found.push({ session, reg })
        } catch { /* llave vieja o borrada: se ignora */ }
      }
      if (alive) setMine(found)
    }
    load()
    return () => { alive = false }
  }, [leagueId])

  if (!league) return null
  if (!info && !loadError) return <Loader show />

  const open = info?.open ? info : null
  const fields = fieldsOf(open?.fields)
  const category = open?.categories.find(c => String(c.id) === categoryId)
  const rules = open?.rules?.trim()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!open || !leagueId) return
    if (!categoryId) { setError('Elige la categoría'); return }
    if (!phone.trim() && !email.trim()) { setError('Deja un teléfono o un correo para que la liga te contacte'); return }
    if (rules && !accept) { setError('Para inscribirte hay que aceptar el reglamento'); return }
    try {
      setBusy(true)
      setError('')
      const res = await createRegistration(leagueId, categoryId, {
        team_name: teamName.trim(),
        primary_color: useColors ? color1 : null,
        secondary_color: useColors ? color2 : null,
        captain_name: captain.trim(),
        captain_phone: phone.trim() || null,
        captain_email: email.trim() || null,
        accept_rules: accept,
        captain_plays: plays,
        captain_number: number,
        captain_position: position
      })
      const session = { id: res.id, token: res.token }
      saveRegSession(leagueId, session)
      navigate(`/${slug}/inscripcion/mi${sessionHash(session)}`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rg-container">
      <header className="rg-head">
        <span className="rg-eyebrow">{league.name}{open ? ` · ${open.season_name}` : ''}</span>
        <h1 className="rg-title">Inscribe a tu equipo</h1>
        {open?.closes && <p className="rg-sub">Las inscripciones cierran el {shortDate(open.closes)}.</p>}
      </header>

      {mine.length > 0 && (
        <section className="rg-mine" aria-labelledby="rg-mine-title">
          <h2 id="rg-mine-title" className="rg-h2">Ya inscribiste desde este celular</h2>
          {mine.map(({ session, reg }) => (
            <Link key={session.id} to={`/${slug}/inscripcion/mi${sessionHash(session)}`}>
              <b>{reg.team_name}</b>
              <StatusPill status={reg.status} />
            </Link>
          ))}
        </section>
      )}

      {loadError && <p className="rg-empty" role="alert">{loadError}</p>}

      {info && !info.open && (
        <div className="rg-card">
          <h2 className="rg-h2">Las inscripciones están cerradas</h2>
          <p className="rg-help">Cuando la liga abra la siguiente temporada, aquí podrás inscribir a tu equipo.</p>
          <Button variant="ghost" to={`/${slug}`}>Ir a la liga</Button>
        </div>
      )}

      {open && (
        <>
          <Steps current={0} />
          {open.categories.length === 0 ? (
            <p className="rg-empty">La liga todavía no tiene categorías abiertas para inscribirse.</p>
          ) : (
            <form className="rg-form" onSubmit={submit} noValidate>
              <Field label="Nombre del equipo" value={teamName} onChange={e => setTeamName(e.target.value)} maxLength={40} required />

              <fieldset className="rg-cats">
                <legend>Categoría</legend>
                {open.categories.map(c => (
                  <label key={c.id} className={`rg-cat${isFull(c) ? ' is-full' : ''}`}>
                    <input type="radio" name="rg-cat" value={c.id} checked={categoryId === String(c.id)} onChange={() => setCategoryId(String(c.id))} />
                    <b>{c.name}</b>
                    <span>{spotsLabel(c)}</span>
                  </label>
                ))}
              </fieldset>
              {category && isFull(category) && (
                <p className="rg-help">Esta categoría ya está llena: tu equipo quedará en lista de espera y la liga te avisará si se abre un lugar.</p>
              )}

              <div className="rg-card">
                <Toggle checked={useColors} onChange={setUseColors} label="Elegir colores del equipo" />
                {useColors && (
                  <div className="rg-colors">
                    <label className="rg-color"><input type="color" value={color1} onChange={e => setColor1(e.target.value)} /> Principal</label>
                    <label className="rg-color"><input type="color" value={color2} onChange={e => setColor2(e.target.value)} /> Secundario</label>
                  </div>
                )}
                <p className="rg-help">El logo se lo puedes mandar a la liga; ellos lo suben.</p>
              </div>

              <h2 className="rg-h2">Tus datos</h2>
              <Field label="Tu nombre" value={captain} onChange={e => setCaptain(e.target.value)} maxLength={60} autoComplete="name" required />
              <div className="rg-row">
                <Field label="Teléfono" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={30} autoComplete="tel" />
                <Field label="Correo" type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={120} autoComplete="email" hint="Opcional. Con él la liga te puede dar acceso para manejar tu roster." />
              </div>

              <div className="rg-card">
                <Toggle checked={plays} onChange={setPlays} label="También juego en el equipo" />
                {plays && (fields.number || fields.position) && (
                  <div className="rg-row">
                    {fields.number && <Field label="Tu número" inputMode="numeric" value={number} onChange={e => setNumber(e.target.value.replace(/\D/g, '').slice(0, 3))} />}
                    {fields.position && (
                      <Field as="select" label="Tu posición" value={position} onChange={e => setPosition(e.target.value)}>
                        <option value="">Sin definir</option>
                        {POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
                      </Field>
                    )}
                  </div>
                )}
              </div>

              {rules && (
                <div className="rg-card">
                  <h2 className="rg-h2">Reglamento</h2>
                  <p className="rg-rules" tabIndex={0}>{rules}</p>
                  <label className="rg-check">
                    <input type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} />
                    <span>Leí y acepto el reglamento de la liga y el <Link to="/privacidad">aviso de privacidad</Link>.</span>
                  </label>
                </div>
              )}

              <div className="rg-note"><RegIcon name="user" /><span>No necesitas cuenta. Después de este paso agregas a tus jugadores o les pasas un enlace para que se registren solos.</span></div>

              {error && <p className="fs-field-error" role="alert">{error}</p>}
              <div className="rg-sticky">
                <Button type="submit" block size="lg" disabled={busy} arrow>{busy ? 'Guardando…' : 'Siguiente'}</Button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  )
}

export default Registration
