import { useId, useState } from 'react'
import './BarChart.css'

// Mejoras · E3 — Gráfica de barras de una sola serie (un color), con
// detalle al pasar el mouse o con el teclado, y vista de tabla.

export type Bar = {
  key: string
  /** Etiqueta del eje (vacía = no se escribe; el detalle sí la muestra). */
  axis: string
  /** Nombre completo para el detalle y la tabla. */
  label: string
  value: number
  /** Texto corto sobre la barra (p. ej. "J6"). */
  mark?: string
  detail?: string
}

type Props = {
  data: Bar[]
  label: string
  unit: string
  height?: number
  format?: (n: number) => string
}

const fmt = (n: number) => n.toLocaleString('es-MX')

function niceMax(v: number) {
  if (v <= 4) return 4
  const pow = 10 ** Math.floor(Math.log10(v))
  const step = [1, 2, 2.5, 5, 10].map(s => s * pow).find(s => s * 4 >= v) || pow * 10
  return step * 4
}

function BarChart({ data, label, unit, height = 220, format = fmt }: Props) {
  const [active, setActive] = useState<number | null>(null)
  const tableId = useId()
  const W = 1000
  const L = 48, R = 8, T = 22, B = 26
  const max = niceMax(Math.max(0, ...data.map(d => d.value)))
  const pw = W - L - R
  const ph = height - T - B
  const slot = data.length ? pw / data.length : pw
  const bw = Math.max(3, Math.min(48, slot - 4))
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max]
  const y = (v: number) => T + ph - (v / max) * ph
  const shown = active != null ? data[active] : null

  if (!data.length) return <p className="an-empty">Todavía no hay datos en este periodo.</p>

  return (
    <div className="an-chart">
      <div className="an-chart-plot">
        <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} aria-describedby={tableId} onMouseLeave={() => setActive(null)}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="an-grid" />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" className="an-tick">{format(Math.round(t))}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = L + i * slot + (slot - bw) / 2
            const h = Math.max(d.value > 0 ? 2 : 0, (d.value / max) * ph)
            const top = T + ph - h
            const r = Math.min(4, bw / 2, h)
            return (
              <g key={d.key} className={active === i ? 'is-active' : ''}>
                {h > 0 && (
                  <path
                    className="an-bar"
                    d={`M${x},${T + ph} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${T + ph} Z`}
                  />
                )}
                {d.mark && <text x={x + bw / 2} y={top - 6} textAnchor="middle" className="an-mark">{d.mark}</text>}
                {d.axis && <text x={x + bw / 2} y={height - 8} textAnchor="middle" className="an-tick">{d.axis}</text>}
                {/* Zona para el mouse: toda la columna, más grande que la barra */}
                <rect x={L + i * slot} y={T} width={slot} height={ph} fill="transparent" onMouseEnter={() => setActive(i)} />
              </g>
            )
          })}
          <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} className="an-axis" />
        </svg>
        {shown && active != null && (
          <div className="an-tip" style={{ left: `${((L + (active + 0.5) * slot) / W) * 100}%` }} role="status">
            <b>{shown.label}</b>
            <span>{format(shown.value)} {unit}</span>
            {shown.detail && <span>{shown.detail}</span>}
          </div>
        )}
      </div>
      <details className="an-table">
        <summary>Ver como tabla</summary>
        <table id={tableId}>
          <thead><tr><th scope="col">{label}</th><th scope="col">{unit[0].toUpperCase() + unit.slice(1)}</th></tr></thead>
          <tbody>
            {data.map(d => <tr key={d.key}><th scope="row">{d.label}</th><td>{format(d.value)}</td></tr>)}
          </tbody>
        </table>
      </details>
    </div>
  )
}

export default BarChart
