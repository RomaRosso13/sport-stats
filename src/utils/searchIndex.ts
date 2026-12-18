/**
 * Mejoras · A6 — Búsqueda global.
 * Utilidades puras: normalizar texto (sin acentos ni mayúsculas), puntuar
 * coincidencias y partir el texto para resaltar lo que coincidió.
 */

/** "Águilas  Dorádas" → "aguilas doradas" */
export function normalizeText(text: string | null | undefined): string {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function tokenize(query: string): string[] {
  return normalizeText(query).replace(/[#.,;:!¡?¿"'()]/g, ' ').split(' ').filter(Boolean)
}

/**
 * Qué tan bien coincide un token con un texto ya normalizado.
 * 0 = no coincide · 4 igual · 3 empieza igual · 2 inicio de palabra · 1 dentro.
 */
function tokenScore(haystack: string, token: string): number {
  if (!token) return 0
  if (haystack === token) return 4
  if (haystack.startsWith(token)) return 3
  if (haystack.includes(` ${token}`) || haystack.includes(`-${token}`)) return 2
  // Dentro de una palabra solo cuenta con 3+ letras ("ra" no debe traer medio mundo).
  if (token.length >= 3 && haystack.includes(token)) return 1
  return 0
}

/**
 * Puntúa un texto contra todos los tokens: todos deben coincidir. `extra`
 * son textos secundarios (equipo del jugador, número) que también cuentan
 * pero valen menos.
 */
export function scoreText(text: string, tokens: string[], extra: string[] = []): number {
  if (!tokens.length) return 0
  const main = normalizeText(text)
  const others = extra.map(normalizeText).filter(Boolean)
  let total = 0
  for (const token of tokens) {
    const direct = tokenScore(main, token)
    if (direct) {
      total += direct * 10
      continue
    }
    const fallback = Math.max(0, ...others.map(o => tokenScore(o, token)))
    if (!fallback) return 0
    total += fallback * 4
  }
  // Nombres cortos y exactos primero: "Toros" antes que "Toros del Norte B".
  return total - Math.min(main.length, 40) / 40
}

/**
 * Parte `text` en trozos marcando los que coinciden con algún token, sin
 * importar acentos: "Águilas" con "agui" → [{text:"Águ", hit:true}, {text:"ilas", hit:false}].
 */
export function highlightParts(text: string, tokens: string[]): { text: string; hit: boolean }[] {
  const source = String(text ?? '')
  if (!tokens.length || !source) return [{ text: source, hit: false }]

  // Versión normalizada carácter por carácter para conservar posiciones.
  const chars = [...source]
  const norm = chars.map(c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().charAt(0) || c)
  const flat = norm.join('')
  const marks = new Array(chars.length).fill(false)

  for (const token of tokens) {
    let from = 0
    let index = flat.indexOf(token, from)
    while (index !== -1) {
      for (let i = index; i < index + token.length && i < marks.length; i++) marks[i] = true
      from = index + token.length
      index = flat.indexOf(token, from)
    }
  }

  const parts: { text: string; hit: boolean }[] = []
  chars.forEach((c, i) => {
    const last = parts[parts.length - 1]
    if (last && last.hit === marks[i]) last.text += c
    else parts.push({ text: c, hit: marks[i] })
  })
  return parts
}

/** "toros vs aguilas" / "toros contra aguilas" → ["toros", "aguilas"] */
export function splitVersus(query: string): [string, string] | null {
  const parts = normalizeText(query).split(/\s+(?:vs\.?|v\.?|contra|-)\s+/)
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  return [parts[0], parts[1]]
}
