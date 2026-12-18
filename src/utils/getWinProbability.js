// Estima la fuerza de un equipo a partir de su historial en la liga (puntos
// de liga sobre puntos posibles) — no es un modelo estadístico real, solo
// una referencia visual basada en su récord de la temporada.
function teamStrength(row) {
  if (!row || !row.pj) return 0.5
  return row.puntos / (row.pj * 2)
}

export function getWinProbabilities(localRow, visitRow) {
  const local = teamStrength(localRow)
  const visit = teamStrength(visitRow)
  const total = local + visit

  if (total === 0) return { local: 50, visit: 50 }

  const localPct = Math.round((local / total) * 100)
  return { local: localPct, visit: 100 - localPct }
}
