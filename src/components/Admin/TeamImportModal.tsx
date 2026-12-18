import { useRef, useState } from 'react'
import type { CSSProperties, DragEvent } from 'react'
import { Button, Modal } from '../ui'
import type { ModalSuccess } from '../ui'
import { createTeam, getTeamsByCategoryId } from '../../services/team.service'
import { createPlayersBulk } from '../../services/player.service.js'
import { undoTeamImport } from '../../services/import_undo.service.js'
import { MAX_ROWS, TEMPLATE_HEADERS, planImport, planLabel } from '../../utils/teamImport'
import type { Cell, ImportPlan, ImportRow, ImportTeam } from '../../utils/teamImport'
import './TeamImportModal.css'
import { trackAction } from '../../libs/tracker'

// Mejoras · B8 — Importar equipos con su roster desde Excel (maqueta
// "Importar equipos desde Excel"): subir → revisar → listo. Las librerías
// de Excel se descargan solo al usarlas.

type Props = {
  categoryId: number | string
  categoryLabel?: string
  onClose: () => void
  onImported: () => void
}

const ROW_LABEL: Record<ImportRow['status'], string> = { ok: 'Se crea', warn: '', skip: '' }

async function downloadTemplate() {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const head = TEMPLATE_HEADERS.map(value => ({ value, fontWeight: 'bold' as const, textColor: '#FFFFFF', backgroundColor: '#0E0E10' }))
  const examples: (string | number | null)[][] = [
    ['Halcones Rojos', 12, 'Diego Ramírez', 'QB', '#C2410C'],
    ['Halcones Rojos', 7, 'Luis Herrera', 'WR', null],
    ['Lobos', 1, 'Mario Peña', 'RB', '#0E0E10']
  ]
  const rows = [head, ...examples.map(r => r.map(value => (value == null ? null : { value })))]
  await writeXlsxFile(rows, {
    sheet: 'Equipos',
    columns: [{ width: 24 }, { width: 10 }, { width: 28 }, { width: 12 }, { width: 18 }],
    stickyRowsCount: 1
  }).toFile('plantilla_equipos.xlsx')
}

function TeamGroup({ team, open }: { team: Pick<ImportTeam, 'name' | 'existingId' | 'franchise' | 'color' | 'rows'>; open: boolean }) {
  const created = team.rows.filter(r => r.status !== 'skip').length
  const issues = team.rows.filter(r => r.status !== 'ok').length
  const tag = team.franchise ? ['Franquicia · sin cambios', 'is-skip'] : team.existingId ? ['Ya existe · se suman', 'is-old'] : team.name ? ['Nuevo', 'is-new'] : ['Sin equipo', 'is-skip']
  return (
    <details className="tim-team" open={open}>
      <summary>
        <span className="tim-dot" style={{ background: team.color || 'var(--control-border)' } as CSSProperties} aria-hidden="true" />
        <b>{team.name || 'Renglones sin equipo'}</b>
        <span className={`tim-tag ${tag[1]}`}>{tag[0]}</span>
        <span className="tim-count">
          {created} jugador{created === 1 ? '' : 'es'}{issues ? ` · ${issues} con aviso` : ''}
        </span>
      </summary>
      <div className="tim-table-wrap">
        <table className="tim-table">
          <thead>
            <tr><th scope="col">Renglón</th><th scope="col">Núm.</th><th scope="col">Jugador</th><th scope="col">Posición</th><th scope="col">Estado</th></tr>
          </thead>
          <tbody>
            {team.rows.map(r => (
              <tr key={r.row} className={`is-${r.status}`}>
                <td className="tim-muted">{r.row}</td>
                <td><b>{r.number ?? '—'}</b></td>
                <td>{r.name || <i className="tim-empty">(vacío)</i>}</td>
                <td className="tim-muted">{r.position || '—'}</td>
                <td><span className={`tim-tag is-${r.status}`}>{r.note || ROW_LABEL[r.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

type Created = { teamIds: (number | string)[]; addedPlayerIds: (number | string)[]; allPlayerIds: (number | string)[] }

// Mejoras · B11 — "Deshacer importación" en la pantalla de listo.
function ImportUndo({ created, onUndone }: { created: Created; onUndone: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState('')

  async function undo() {
    try {
      setState('busy')
      setError('')
      await undoTeamImport(created)
      setState('done')
      onUndone()
    } catch (err) {
      console.error(err)
      setState('idle')
      setError((err as Error).message || 'No se pudo deshacer')
    }
  }

  if (state === 'done') {
    return <p className="tim-undo is-done" role="status">Listo: se quitó todo lo que creó la importación.</p>
  }
  return (
    <div className="tim-undo">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></svg>
      <span>
        {error
          ? <b className="tim-undo-error" role="alert">No se pudo deshacer: {error}.</b>
          : '¿Subiste el archivo equivocado? Puedes quitar todo lo que se creó mientras nadie capture partidos con estos equipos.'}
      </span>
      <button type="button" className="tim-undo-btn" onClick={undo} disabled={state === 'busy' || !!error}>
        {state === 'busy' ? 'Deshaciendo…' : 'Deshacer importación'}
      </button>
    </div>
  )
}

function TeamImportModal({ categoryId, categoryLabel, onClose, onImported }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [fileName, setFileName] = useState('')
  const [reading, setReading] = useState(false)
  const [running, setRunning] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [done, setDone] = useState<ModalSuccess | null>(null)

  async function readFile(file?: File | null) {
    if (!file) return
    if (!/\.xlsx$/i.test(file.name)) { setError('Elige un archivo de Excel (.xlsx). Si lo tienes en .xls o .csv, ábrelo en Excel y guárdalo como .xlsx.'); return }
    try {
      setReading(true)
      setError('')
      const [{ readSheet }, existing] = await Promise.all([import('read-excel-file/browser'), getTeamsByCategoryId(categoryId)])
      const sheet = (await readSheet(file)) as Cell[][]
      setPlan(planImport(sheet, existing || []))
      setFileName(file.name)
    } catch (err) {
      console.error(err)
      const msg = (err as Error).message || ''
      setError(/columna|vacío|máximo/.test(msg) ? msg : 'No pude leer el archivo. Revisa que sea un Excel (.xlsx) que se abra bien.')
    } finally {
      setReading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault()
    setDragging(false)
    readFile(e.dataTransfer.files?.[0])
  }

  async function run() {
    if (!plan) return
    const work = plan.teams.filter(t => !t.existingId || t.rows.some(r => r.status !== 'skip'))
    let teamsMade = 0
    let playersMade = 0
    const created: Created = { teamIds: [], addedPlayerIds: [], allPlayerIds: [] }
    trackAction('import_excel') // Mejoras · E3
    try {
      setError('')
      for (const [i, team] of work.entries()) {
        setRunning(`Creando ${i + 1} de ${work.length}: ${team.name}…`)
        let teamId = team.existingId
        if (!teamId) {
          const newTeam = await createTeam(categoryId, { name: team.name, logoUrl: null, primaryColor: team.color })
          teamId = newTeam.id
          created.teamIds.push(newTeam.id)
          teamsMade++
        }
        const rows = team.rows.filter(r => r.status !== 'skip')
        const players = ((await createPlayersBulk(teamId, rows)) || []) as { id: number }[]
        created.allPlayerIds.push(...players.map(p => p.id))
        if (team.existingId) created.addedPlayerIds.push(...players.map(p => p.id))
        playersMade += rows.length
      }
      const joined = work.filter(t => t.existingId).map(t => t.name)
      setDone({
        title: [teamsMade && `${teamsMade} equipo${teamsMade === 1 ? '' : 's'}`, `${playersMade} jugador${playersMade === 1 ? '' : 'es'}`].filter(Boolean).join(' y ') + ' listos',
        text: [
          joined.length && `Se sumaron jugadores a ${joined.join(', ')}.`,
          plan.skipped && `${plan.skipped} renglón${plan.skipped === 1 ? '' : 'es'} no se crearon; agrégalos a mano o sube el archivo corregido.`
        ].filter(Boolean).join(' ') || undefined,
        actions: (
          <>
            <Button variant="ghost" onClick={() => { setDone(null); setPlan(null); setFileName('') }}>Importar otro</Button>
            <Button onClick={onClose} autoFocus>Ver los equipos</Button>
            <ImportUndo created={created} onUndone={onImported} />
          </>
        )
      })
    } catch (err) {
      console.error(err)
      setError(`Se detuvo: ${(err as Error).message}. Lo anterior sí se creó (${teamsMade} equipos, ${playersMade} jugadores); revisa antes de volver a subir el archivo.`)
    } finally {
      setRunning('')
      onImported()
    }
  }

  const eyebrow = `Equipos${categoryLabel ? ` · ${categoryLabel}` : ''}`

  if (!plan) {
    return (
      <Modal
        onClose={onClose}
        title="Importar desde Excel"
        eyebrow={eyebrow}
        steps={{ current: 1, total: 3 }}
        className="tim"
        error={error}
        busy={reading}
        success={done}
        footer={<Button variant="ghost" onClick={onClose}>Cancelar</Button>}
      >
        <label
          className={`tim-drop${dragging ? ' is-over' : ''}${reading ? ' is-busy' : ''}`}
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="tim-drop-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
          </span>
          <b>{reading ? 'Leyendo el archivo…' : 'Arrastra tu archivo aquí'}</b>
          <span>o toca para elegirlo · .xlsx</span>
          <input ref={inputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={reading} onChange={e => readFile(e.target.files?.[0])} />
        </label>
        <div className="tim-tip">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>
          <span>¿Primera vez? Baja la plantilla, llénala y súbela.</span>
          <button type="button" className="tim-link" onClick={() => downloadTemplate().catch(() => setError('No se pudo generar la plantilla'))}>Descargar plantilla</button>
        </div>
        <p className="tim-help">
          <b>Columnas:</b> Equipo y Jugador (obligatorias) · Número, Posición y Color del equipo (opcionales). Un renglón por jugador; el nombre del equipo se repite en cada renglón. Máximo {MAX_ROWS} renglones.
        </p>
      </Modal>
    )
  }

  const firstWithIssues = plan.teams.findIndex(t => t.rows.some(r => r.status !== 'ok'))
  const openIndex = firstWithIssues >= 0 ? firstWithIssues : 0
  const nothing = plan.players === 0 && plan.newTeams === 0

  return (
    <Modal
      onClose={onClose}
      title="Revisa antes de crear"
      eyebrow={eyebrow}
      steps={{ current: 2, total: 3 }}
      size="xl"
      className="tim"
      error={error}
      busy={!!running}
      success={done}
      hint={running || 'Los renglones marcados “se omite” no se crean. Puedes corregir el Excel y volver a subirlo.'}
      footer={
        <>
          <Button variant="ghost" onClick={() => { setPlan(null); setError('') }} disabled={!!running}>Elegir otro archivo</Button>
          <Button onClick={run} disabled={!!running || nothing}>{running ? 'Creando…' : planLabel(plan)}</Button>
        </>
      }
    >
      <p className="tim-file">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" /><path d="M14 3v5h5" /></svg>
        <b>{fileName}</b> · {plan.read} renglón{plan.read === 1 ? '' : 'es'} leído{plan.read === 1 ? '' : 's'}
      </p>
      <div className="tim-cards">
        <div><span>Equipos nuevos</span><b>{plan.newTeams}</b></div>
        <div><span>Ya existen</span><b>{plan.existingTeams}</b><small>se suman jugadores</small></div>
        <div><span>Jugadores</span><b>{plan.players}</b></div>
        <div className={plan.skipped ? 'is-warn' : ''}><span>Se omiten</span><b>{plan.skipped}</b><small>no se crean</small></div>
      </div>
      <div className="tim-teams">
        {plan.teams.map((t, i) => <TeamGroup key={t.key} team={t} open={i === openIndex} />)}
        {plan.loose.length > 0 && <TeamGroup team={{ name: '', existingId: null, franchise: false, color: null, rows: plan.loose }} open={false} />}
      </div>
    </Modal>
  )
}

export default TeamImportModal
