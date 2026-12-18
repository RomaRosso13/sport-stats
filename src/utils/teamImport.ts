// Mejoras · B8 — Importar equipos con su roster desde Excel.
// Lee las filas de la hoja (la primera es de títulos), las agrupa por
// equipo y decide qué se crea, qué se crea con un ajuste y qué se omite.
// No toca la base de datos: eso lo hace el modal con el "plan" que sale de aquí.

export type Cell = string | number | boolean | Date | null | undefined

export type RowStatus = 'ok' | 'warn' | 'skip'
export type ImportRow = {
  /** Renglón en Excel (1 = títulos). */
  row: number
  name: string
  number: number | null
  position: string
  status: RowStatus
  note?: string
}
export type ImportTeam = {
  key: string
  name: string
  existingId: number | string | null
  /** Equipo que ya existe y es franquicia: sus jugadores se agregan desde su roster. */
  franchise: boolean
  color: string | null
  rows: ImportRow[]
}
export type ImportPlan = {
  teams: ImportTeam[]
  /** Renglones sin equipo. */
  loose: ImportRow[]
  read: number
  newTeams: number
  existingTeams: number
  players: number
  skipped: number
}

export type ExistingTeam = {
  id: number | string
  name: string
  franchise_id?: number | string | null
  Player?: { name: string; number?: number | string | null; active?: boolean | null }[]
}

export const MAX_ROWS = 1000
export const TEMPLATE_HEADERS = ['Equipo', 'Número', 'Jugador', 'Posición', 'Color del equipo'] as const

/** Sin acentos, minúsculas, espacios simples. */
export function normalizeName(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

const HEADER_ALIASES: Record<'team' | 'number' | 'player' | 'position' | 'color', string[]> = {
  team: ['equipo', 'team', 'nombre del equipo', 'club'],
  number: ['numero', 'num', 'no', 'n', '#', 'dorsal', 'jersey', 'numero de jugador'],
  player: ['jugador', 'nombre', 'nombre del jugador', 'player', 'nombre completo'],
  position: ['posicion', 'pos', 'position'],
  color: ['color', 'color del equipo', 'color equipo']
}

const headerKey = (v: Cell) => normalizeName(String(v ?? '')).replace(/[.:]/g, '').trim()

export function findColumns(header: Cell[]) {
  const cols: Partial<Record<keyof typeof HEADER_ALIASES, number>> = {}
  header.forEach((cell, i) => {
    const k = headerKey(cell)
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [keyof typeof HEADER_ALIASES, string[]][]) {
      if (cols[field] == null && aliases.includes(k)) cols[field] = i
    }
  })
  const missing = [cols.team == null && 'Equipo', cols.player == null && 'Jugador'].filter(Boolean) as string[]
  return { cols, missing }
}

const text = (v: Cell) => (v instanceof Date ? '' : String(v ?? '').replace(/\s+/g, ' ').trim())

export function parseHexColor(v: Cell): string | null {
  const s = text(v).replace(/^#/, '')
  if (/^[0-9a-f]{6}$/i.test(s)) return `#${s.toUpperCase()}`
  if (/^[0-9a-f]{3}$/i.test(s)) return `#${s.split('').map(c => c + c).join('').toUpperCase()}`
  return null
}

function parseNumber(v: Cell): { value: number | null; invalid: boolean } {
  const s = text(v)
  if (!s) return { value: null, invalid: false }
  if (!/^\d{1,3}(\.0+)?$/.test(s)) return { value: null, invalid: true }
  return { value: Number(s), invalid: false }
}

/** Arma el plan. Lanza un Error con mensaje para el usuario si la hoja no sirve. */
export function planImport(sheet: Cell[][], existing: ExistingTeam[]): ImportPlan {
  if (!sheet.length) throw new Error('El archivo está vacío.')
  const { cols, missing } = findColumns(sheet[0])
  if (missing.length) {
    throw new Error(`No encontré la${missing.length > 1 ? 's' : ''} columna${missing.length > 1 ? 's' : ''} ${missing.join(' y ')}. Usa la plantilla o revisa que la primera fila tenga los títulos.`)
  }
  const body = sheet.slice(1)
  if (body.length > MAX_ROWS) throw new Error(`El archivo tiene ${body.length} renglones; el máximo es ${MAX_ROWS}.`)

  const existingByName = new Map(existing.map(t => [normalizeName(t.name), t]))
  const teams = new Map<string, ImportTeam>()
  const usedNumbers = new Map<string, Set<number>>()
  const usedNames = new Map<string, Set<string>>()
  const loose: ImportRow[] = []
  let read = 0

  body.forEach((cells, i) => {
    const at = (c?: number) => (c == null ? null : cells[c])
    const teamName = text(at(cols.team))
    const name = text(at(cols.player))
    const position = text(at(cols.position)).slice(0, 40)
    const num = parseNumber(at(cols.number))
    if (!teamName && !name && num.value == null && !position) return // renglón vacío
    read++
    const row: ImportRow = { row: i + 2, name: name.slice(0, 80), number: num.value, position, status: 'ok' }

    if (!teamName) {
      loose.push({ ...row, status: 'skip', note: 'Falta el equipo · se omite' })
      return
    }

    const key = normalizeName(teamName)
    let team = teams.get(key)
    if (!team) {
      const ex = existingByName.get(key)
      team = { key, name: ex?.name || teamName.slice(0, 60), existingId: ex?.id ?? null, franchise: !!ex?.franchise_id, color: null, rows: [] }
      teams.set(key, team)
      const roster = (ex?.Player || []).filter(p => p.active !== false)
      usedNumbers.set(key, new Set(roster.filter(p => p.number != null && p.number !== '').map(p => Number(p.number)).filter(Number.isFinite)))
      usedNames.set(key, new Set((ex?.Player || []).map(p => normalizeName(p.name))))
    }
    if (!team.color && !team.existingId) team.color = parseHexColor(at(cols.color))

    const names = usedNames.get(key) as Set<string>
    const numbers = usedNumbers.get(key) as Set<number>

    if (!name) {
      row.status = 'skip'; row.note = 'Falta el nombre · se omite'
    } else if (team.franchise) {
      row.status = 'skip'; row.note = 'Es franquicia · agrégalo desde su roster'
    } else if (names.has(normalizeName(name))) {
      const inFile = team.rows.some(r => r.status !== 'skip' && normalizeName(r.name) === normalizeName(name))
      row.status = 'skip'; row.note = inFile ? 'Repetido en el archivo · se omite' : 'Ya está en el roster · se omite'
    } else {
      names.add(normalizeName(name))
      if (num.invalid) {
        row.status = 'warn'; row.note = 'Número no válido · va sin número'
      } else if (num.value != null && numbers.has(num.value)) {
        row.status = 'warn'; row.note = `Núm. ${num.value} repetido · va sin número`; row.number = null
      }
      if (row.number != null) numbers.add(row.number)
    }
    team.rows.push(row)
  })

  const list = [...teams.values()]
  const all = [...list.flatMap(t => t.rows), ...loose]
  return {
    teams: list,
    loose,
    read,
    newTeams: list.filter(t => !t.existingId).length,
    existingTeams: list.filter(t => t.existingId && t.rows.some(r => r.status !== 'skip')).length,
    players: all.filter(r => r.status !== 'skip').length,
    skipped: all.filter(r => r.status === 'skip').length
  }
}

/** "Crear 4 equipos y 58 jugadores" */
export function planLabel(plan: Pick<ImportPlan, 'newTeams' | 'players'>) {
  const parts = [
    plan.newTeams && `${plan.newTeams} equipo${plan.newTeams === 1 ? '' : 's'}`,
    plan.players && `${plan.players} jugador${plan.players === 1 ? '' : 'es'}`
  ].filter(Boolean)
  return parts.length ? `Crear ${parts.join(' y ')}` : 'Nada que crear'
}
