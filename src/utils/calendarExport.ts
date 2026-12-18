/**
 * Mejoras · A3 "Agregar al calendario".
 * Arma archivos .ics (Apple Calendar, Outlook, Google y casi cualquier app)
 * y enlaces de Google Calendar para un partido o todos los de un equipo.
 *
 * La función de Supabase `team-calendar` usa una copia de buildIcs/
 * matchToEvent (supabase/functions/team-calendar/index.ts) para la
 * suscripción que se actualiza sola — si cambias el formato aquí, cámbialo
 * también allá.
 */

export const MATCH_MINUTES = 60

type TeamRef = { id?: string | number; name?: string | null }
export type CalendarMatch = {
  id: string | number
  date?: string | null
  hour?: string | null
  status?: string | null
  local_team?: TeamRef | null
  visit_team?: TeamRef | null
  local_points?: number | null
  visit_points?: number | null
  branch?: { name?: string | null; maps_url?: string | null } | null
  field?: { name?: string | null } | null
}

type CalendarEvent = {
  uid: string
  title: string
  date: string // YYYY-MM-DD
  hour?: string | null // HH:MM(:SS)
  minutes?: number
  location?: string
  description?: string
  url?: string
}

const pad = (n: number) => String(n).padStart(2, '0')

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

// Las líneas del formato no deben pasar de 75 caracteres: se continúan con
// un espacio al inicio del siguiente renglón.
function fold(line: string) {
  if (line.length <= 73) return line
  const parts: string[] = []
  for (let i = 0; i < line.length; i += 73) parts.push((i ? ' ' : '') + line.slice(i, i + 73))
  return parts.join('\r\n')
}

function compactDate(date: string) {
  return date.slice(0, 10).replace(/-/g, '')
}

// Hora "flotante" (sin zona): el calendario la toma como hora local, que es
// como la liga publica sus horarios.
function localStamp(date: string, hour: string, plusMinutes = 0) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  const [hh, mm] = hour.split(':').map(Number)
  const dt = new Date(y, m - 1, d, hh || 0, (mm || 0) + plusMinutes)
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`
}

function nextDay(date: string) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  const dt = new Date(y, m - 1, d + 1)
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}`
}

function utcStamp(d = new Date()) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
}

export function matchToEvent(match: CalendarMatch, { leagueName, url }: { leagueName?: string; url?: string } = {}): CalendarEvent | null {
  if (!match?.date) return null
  const a = match.local_team?.name || 'Local'
  const b = match.visit_team?.name || 'Visita'
  const finished = match.status === 'Terminado' && match.local_points != null && match.visit_points != null
  // Mejoras · B3: un pospuesto se marca para que nadie llegue a la cancha.
  const postponed = match.status === 'Pospuesto'
  const title = finished ? `${a} ${match.local_points}–${match.visit_points} ${b}` : `${postponed ? 'POSPUESTO · ' : ''}${a} vs ${b}`
  const location = [match.branch?.name, match.field?.name].filter(Boolean).join(' · ')
  const description = [
    leagueName,
    finished ? 'Resultado final' : null,
    postponed ? 'Partido pospuesto: nueva fecha por definir' : null,
    match.branch?.maps_url ? `Cómo llegar: ${match.branch.maps_url}` : null,
    url ? `Detalles: ${url}` : null
  ].filter(Boolean).join('\n')
  return {
    uid: `match-${match.id}@flag-stats.com`,
    title: leagueName ? `${title} · ${leagueName}` : title,
    date: match.date,
    hour: match.hour,
    minutes: MATCH_MINUTES,
    location,
    description,
    url
  }
}

export function buildIcs(events: CalendarEvent[], calendarName: string) {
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
  events.forEach(ev => {
    lines.push('BEGIN:VEVENT', `UID:${ev.uid}`, `DTSTAMP:${now}`)
    if (ev.hour) {
      lines.push(`DTSTART:${localStamp(ev.date, ev.hour)}`, `DTEND:${localStamp(ev.date, ev.hour, ev.minutes || MATCH_MINUTES)}`)
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compactDate(ev.date)}`, `DTEND;VALUE=DATE:${nextDay(ev.date)}`)
    }
    lines.push(`SUMMARY:${escapeText(ev.title)}`)
    if (ev.location) lines.push(`LOCATION:${escapeText(ev.location)}`)
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`)
    if (ev.url) lines.push(`URL:${ev.url}`)
    lines.push('END:VEVENT')
  })
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

export function downloadIcs(fileName: string, ics: string) {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${fileName.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/-+/g, '-').toLowerCase()}.ics`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Enlace de Google Calendar con el evento ya lleno (no requiere archivo).
export function googleCalendarUrl(ev: CalendarEvent) {
  const dates = ev.hour
    ? `${localStamp(ev.date, ev.hour)}/${localStamp(ev.date, ev.hour, ev.minutes || MATCH_MINUTES)}`
    : `${compactDate(ev.date)}/${nextDay(ev.date)}`
  const params = new URLSearchParams({ action: 'TEMPLATE', text: ev.title, dates })
  if (ev.location) params.set('location', ev.location)
  if (ev.description) params.set('details', ev.description)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

// Suscripción al calendario de un equipo (función de Supabase team-calendar).
export function teamFeedUrl(teamId: string | number) {
  const base = import.meta.env.VITE_SUPABASE_URL
  return base ? `${base}/functions/v1/team-calendar?team=${encodeURIComponent(String(teamId))}` : null
}

export function webcalUrl(httpsUrl: string) {
  return httpsUrl.replace(/^https?:\/\//, 'webcal://')
}

export function googleSubscribeUrl(httpsUrl: string) {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl(httpsUrl))}`
}
