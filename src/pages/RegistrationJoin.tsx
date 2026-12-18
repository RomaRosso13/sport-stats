import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'

import Loader from '../components/common/Loader'
import { Button } from '../components/ui'
import { PlayerFields, RegIcon, TeamLogo } from '../components/registration/RegParts'

import { useLeague } from '../context/LeagueContext'
import { getJoinInfo, joinRegistration } from '../services/registration.service'
import { EMPTY_PLAYER, fieldsOf, toPlayerPayload } from '../utils/registration'
import type { PlayerDraft, RegFields } from '../utils/registration'

import './Registration.css'

// Mejoras · B9 — El jugador se registra solo con el enlace de su equipo
// (maqueta "Jugador: se registra solo"). Sin cuenta.

type JoinInfo =
  | { found: false }
  | {
      found: true
      league_name: string
      team_name: string
      primary_color: string | null
      secondary_color: string | null
      category_name: string
      season_name: string
      fields: RegFields
      rules: string | null
      accepting: boolean
      full: boolean
      status: string
      taken_numbers: number[]
    }

function RegistrationJoin() {
  const { league } = useLeague()
  const { code = '' } = useParams()
  const [info, setInfo] = useState<JoinInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  const [player, setPlayer] = useState<PlayerDraft>({ ...EMPTY_PLAYER })
  const [accept, setAccept] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    async function load() {
      try {
        const data = await getJoinInfo(code)
        if (alive) setInfo(data)
      } catch (err) {
        if (alive) setLoadError((err as Error).message)
      }
    }
    load()
    return () => { alive = false }
  }, [code])

  if (!info && !loadError) return <Loader show />

  const slug = league?.slug
  const team = info?.found ? info : null
  const rules = team?.rules?.trim()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (rules && !accept) { setError('Para registrarte hay que aceptar el reglamento'); return }
    try {
      setBusy(true)
      setError('')
      await joinRegistration(code, { ...toPlayerPayload(player), accept_rules: accept })
      setDone(player.name.trim())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rg-container">
      {loadError && <p className="rg-empty" role="alert">{loadError}</p>}
      {info && !info.found && (
        <div className="rg-card">
          <h1 className="rg-h2">Este enlace no existe</h1>
          <p className="rg-help">Pídele a tu capitán que te lo vuelva a mandar.</p>
          {slug && <Button variant="ghost" to={`/${slug}`}>Ir a la liga</Button>}
        </div>
      )}

      {team && (
        <>
          <div className="rg-team-badge">
            <TeamLogo name={team.team_name} color={team.primary_color} color2={team.secondary_color} />
            <div>
              <span>Te invitaron a</span>
              <b>{team.team_name} · {team.category_name}</b>
              <span>{team.league_name} · {team.season_name}</span>
            </div>
          </div>

          {done ? (
            <section className="rg-alert rg-alert--approved" aria-live="polite">
              <b><RegIcon name="check" />¡Listo, {done}!</b>
              <p>Ya estás en el roster de {team.team_name}. Tu capitán lo verá en su inscripción.</p>
              <Button variant="ghost" onClick={() => { setDone(null); setPlayer({ ...EMPTY_PLAYER }); setAccept(false) }}>Registrar a alguien más</Button>
            </section>
          ) : !team.accepting ? (
            <div className="rg-card">
              <h1 className="rg-h2">{team.full ? 'El roster ya está completo' : 'Este equipo ya no recibe registros'}</h1>
              <p className="rg-help">Habla con tu capitán para que te agregue.</p>
            </div>
          ) : (
            <>
              <h1 className="rg-title">Regístrate en el equipo</h1>
              <form className="rg-form" onSubmit={submit} noValidate>
                <PlayerFields value={player} onChange={setPlayer} fields={fieldsOf(team.fields)} takenNumbers={team.taken_numbers || []} nameLabel="Tu nombre" />
                {rules && (
                  <details className="rg-card">
                    <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 32 }}>Ver reglamento</summary>
                    <p className="rg-rules" tabIndex={0}>{rules}</p>
                  </details>
                )}
                {rules && (
                  <label className="rg-check">
                    <input type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} />
                    <span>Acepto el reglamento de la liga y el <Link to="/privacidad">aviso de privacidad</Link>.</span>
                  </label>
                )}
                <div className="rg-note"><RegIcon name="user" /><span>No necesitas cuenta. Tu nombre y número salen en las estadísticas públicas de la liga.</span></div>
                {error && <p className="fs-field-error" role="alert">{error}</p>}
                <Button type="submit" block size="lg" disabled={busy}>{busy ? 'Registrando…' : 'Unirme al equipo'}</Button>
              </form>
            </>
          )}
        </>
      )}
    </div>
  )
}

export default RegistrationJoin
