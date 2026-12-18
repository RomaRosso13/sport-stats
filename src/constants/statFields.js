// Las 4 estadísticas de siempre (columnas fijas de IndividualStats).
export const STAT_KEYS = ['touchdown', 'touchdown_pass', 'sacks', 'interceptions']

// Mejoras · C1 — hasta 4 estadísticas propias por liga. Cada una usa una
// columna numerada de IndividualStats (custom_1..custom_4); el nombre y si
// es de ofensa o defensa viven en League.stats_config.
export const CUSTOM_STAT_KEYS = ['custom_1', 'custom_2', 'custom_3', 'custom_4']
export const ALL_STAT_KEYS = [...STAT_KEYS, ...CUSTOM_STAT_KEYS]
export const MAX_CUSTOM_STATS = CUSTOM_STAT_KEYS.length

export const DEFAULT_STAT_LABELS = {
  touchdown: 'Touchdowns',
  touchdown_pass: 'Pases de Touchdown',
  sacks: 'Sacks',
  interceptions: 'Intercepciones'
}

export const DEFAULT_STAT_SHORT = {
  touchdown: 'TD',
  touchdown_pass: 'Pase TD',
  sacks: 'Sack',
  interceptions: 'Int.'
}

const BASE_SIDE = { touchdown: 'ofensa', touchdown_pass: 'ofensa', sacks: 'defensa', interceptions: 'defensa' }

export const STAT_LABEL_COLUMNS = {
  touchdown: 'stat_label_touchdown',
  touchdown_pass: 'stat_label_touchdown_pass',
  sacks: 'stat_label_sacks',
  interceptions: 'stat_label_interceptions'
}

/** { off: string[], custom: [{ key, label, short, side }] } siempre válido. */
export function normalizeStatsConfig(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {}
  const off = Array.isArray(cfg.off) ? cfg.off.filter(k => STAT_KEYS.includes(k)) : []
  const used = new Set()
  const custom = (Array.isArray(cfg.custom) ? cfg.custom : [])
    .filter(c => c && CUSTOM_STAT_KEYS.includes(c.key) && String(c.label || '').trim() && !used.has(c.key) && used.add(c.key))
    .map(c => ({
      key: c.key,
      label: String(c.label).trim().slice(0, 40),
      short: String(c.short || c.label).trim().slice(0, 10),
      side: c.side === 'defensa' ? 'defensa' : 'ofensa'
    }))
  // Siempre queda al menos una estadística encendida.
  const activeBase = STAT_KEYS.filter(k => !off.includes(k))
  if (!activeBase.length && !custom.length) return { off: [], custom }
  return { off, custom }
}

/** Estadísticas que usa la liga, en orden: las de siempre encendidas y luego las propias. */
export function getStatKeys(league) {
  const cfg = normalizeStatsConfig(league?.stats_config)
  return [...STAT_KEYS.filter(k => !cfg.off.includes(k)), ...cfg.custom.map(c => c.key)]
}

// Devuelve { touchdown, …, custom_1, … } usando el nombre personalizado de la
// liga si existe, si no el default. Incluye también las apagadas (por si hay
// datos viejos que mostrar).
export function getStatLabels(league) {
  const labels = {}
  STAT_KEYS.forEach(key => {
    const custom = league?.[STAT_LABEL_COLUMNS[key]]
    labels[key] = (custom && custom.trim()) || DEFAULT_STAT_LABELS[key]
  })
  const cfg = normalizeStatsConfig(league?.stats_config)
  CUSTOM_STAT_KEYS.forEach((key, i) => {
    labels[key] = cfg.custom.find(c => c.key === key)?.label || `Estadística ${i + 1}`
  })
  return labels
}

/** Nombre corto para botones y renglones compactos. */
export function getStatShort(league) {
  const labels = getStatLabels(league)
  const cfg = normalizeStatsConfig(league?.stats_config)
  const short = {}
  STAT_KEYS.forEach(key => {
    const renamed = league?.[STAT_LABEL_COLUMNS[key]]?.trim()
    short[key] = renamed && renamed.length <= 10 ? renamed : DEFAULT_STAT_SHORT[key]
  })
  CUSTOM_STAT_KEYS.forEach(key => {
    short[key] = cfg.custom.find(c => c.key === key)?.short || labels[key]
  })
  return short
}

/** 'ofensa' | 'defensa' de cada estadística (para la gráfica del equipo). */
export function getStatSide(league, key) {
  if (BASE_SIDE[key]) return BASE_SIDE[key]
  return normalizeStatsConfig(league?.stats_config).custom.find(c => c.key === key)?.side || 'ofensa'
}
