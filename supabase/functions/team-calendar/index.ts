// Mejoras · A3 — Calendario de un equipo para suscribirse desde Apple
// Calendar, Google Calendar u Outlook. Las apps de calendario vuelven a
// pedir este enlace cada pocas horas, así que si un horario cambia, el
// calendario del aficionado se actualiza solo.
//
//   GET /functions/v1/team-calendar?team=<id del equipo>
//
// Es información pública (la misma que ya muestra el sitio), así que se lee
// con la llave anónima y la función NO pide sesión: las apps de calendario
// no pueden mandar un token. Por eso va con verify_jwt = false en
// supabase/config.toml.
//
// Para desplegar (requiere tus credenciales de Supabase):
//   supabase functions deploy team-calendar --no-verify-jwt
//   (opcional) supabase secrets set SITE_URL=https://flag-stats.com
//
// El formato del .ics es una copia de src/utils/calendarExport.ts — si
// cambias uno, cambia el otro.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const MATCH_MINUTES = 60
const pad = (n: number) => String(n).padStart(2, '0')

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

function fold(line: string) {
  if (line.length <= 73) return line
  const parts: string[] = []
  for (let i = 0; i < line.length; i += 73) parts.push((i ? ' ' : '') + line.slice(i, i + 73))
  return parts.join('\r\n')
}

// Aritmética en UTC solo para sumar minutos/días: el resultado se escribe
// como hora "flotante" (sin zona), que el calendario toma como hora local.
function localStamp(date: string, hour: string, plusMinutes = 0) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  const [hh, mm] = hour.split(':').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d, hh || 0, (mm || 0) + plusMinutes))
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`
}

function dayStamp(date: string, plusDays = 0) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + plusDays))
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}`
}

function utcStamp(d = new Date()) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
}

// deno-lint-ignore no-explicit-any
function buildIcs(matches: any[], calendarName: string, leagueName: string, siteUrl: string, leagueSlug: string | null) {
  const now = utcStamp()
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FlagStats//Calendario//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H'
  ]
  for (const m of matches) {
    if (!m.date) continue
    const a = m.local_team?.name || 'Local'
    const b = m.visit_team?.name || 'Visita'
    const finished = m.status === 'Terminado' && m.local_points != null && m.visit_points != null
    const base = finished ? `${a} ${m.local_points}–${m.visit_points} ${b}` : `${a} vs ${b}`
    const title = leagueName ? `${base} · ${leagueName}` : base
    const url = leagueSlug ? `${siteUrl}/${leagueSlug}/partido/${m.id}` : ''
    const location = [m.branch?.name, m.field?.name].filter(Boolean).join(' · ')
    const description = [
      leagueName,
      finished ? 'Resultado final' : null,
      m.branch?.maps_url ? `Cómo llegar: ${m.branch.maps_url}` : null,
      url ? `Detalles: ${url}` : null
    ].filter(Boolean).join('\n')

    lines.push('BEGIN:VEVENT', `UID:match-${m.id}@flag-stats.com`, `DTSTAMP:${now}`)
    if (m.hour) {
      lines.push(`DTSTART:${localStamp(m.date, m.hour)}`, `DTEND:${localStamp(m.date, m.hour, MATCH_MINUTES)}`)
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dayStamp(m.date)}`, `DTEND;VALUE=DATE:${dayStamp(m.date, 1)}`)
    }
    lines.push(`SUMMARY:${escapeText(title)}`)
    if (location) lines.push(`LOCATION:${escapeText(location)}`)
    if (description) lines.push(`DESCRIPTION:${escapeText(description)}`)
    if (url) lines.push(`URL:${url}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

function textResponse(status: number, body: string) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' }
  })
}

Deno.serve(async (req) => {
  const teamParam = new URL(req.url).searchParams.get('team') || ''
  if (!/^\d+$/.test(teamParam)) return textResponse(400, 'Falta el parámetro team')
  const teamId = Number(teamParam)

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!)
  const siteUrl = (Deno.env.get('SITE_URL') || 'https://flag-stats.com').replace(/\/$/, '')

  try {
    const { data: team, error: teamError } = await supabase
      .from('Team')
      .select('id, name, category:category_id ( type, season:season_id ( name, league:league_id ( name, slug ) ) )')
      .eq('id', teamId)
      .single()
    if (teamError || !team) return textResponse(404, 'Equipo no encontrado')

    const { data: matches, error: matchError } = await supabase
      .from('Match')
      .select(`
        id, date, hour, status, local_points, visit_points,
        local_team:local_team_id ( name ),
        visit_team:visit_team_id ( name ),
        branch:branch_id ( name, maps_url ),
        field:field_id ( name )
      `)
      .or(`local_team_id.eq.${teamId},visit_team_id.eq.${teamId}`)
      .order('date', { ascending: true })
    if (matchError) throw matchError

    // deno-lint-ignore no-explicit-any
    const category = (team as any).category
    const league = category?.season?.league
    const calendarName = [team.name, category?.type, league?.name].filter(Boolean).join(' · ')
    const ics = buildIcs(matches || [], calendarName, league?.name || '', siteUrl, league?.slug || null)

    return new Response(ics, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `inline; filename="equipo-${teamId}.ics"`,
        'Cache-Control': 'public, max-age=900',
        'Access-Control-Allow-Origin': '*'
      }
    })
  } catch (err) {
    console.error(err)
    return textResponse(500, 'No se pudo generar el calendario')
  }
})
