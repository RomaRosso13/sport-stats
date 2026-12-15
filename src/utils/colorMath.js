export function hexToRgb(hex) {
  const clean = hex.replace('#', '')
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean

  const value = parseInt(full, 16)
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255
  }
}

export function darken(rgb, amount) {
  const shade = c => Math.round(c * (1 - amount))
  return `rgb(${shade(rgb.r)}, ${shade(rgb.g)}, ${shade(rgb.b)})`
}

export function mixWithWhite(rgb, amount) {
  const tint = c => Math.round(c + (255 - c) * amount)
  return `rgb(${tint(rgb.r)}, ${tint(rgb.g)}, ${tint(rgb.b)})`
}

// Igual que mixWithWhite pero mezclando hacia el tono oscuro de superficie
// del modo noche (--bg-surface), no hacia blanco — así los fondos "suaves"
// de acento (tags, headers) quedan tenues sobre fondo oscuro en vez de
// seguir viéndose casi blancos.
export function mixWithDark(rgb, amount) {
  const base = { r: 23, g: 23, b: 26 } // #17171A (--surface oscuro, rediseño 2027)
  const tint = (c, b) => Math.round(c + (b - c) * amount)
  return `rgb(${tint(rgb.r, base.r)}, ${tint(rgb.g, base.g)}, ${tint(rgb.b, base.b)})`
}

export function isValidHex(hex) {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(hex)
}

// Luminancia relativa (WCAG) de un color hex, de 0 (negro) a 1 (blanco).
export function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex)
  const lin = c => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

// Texto legible encima de un color de equipo: blanco sobre colores oscuros,
// tinta sobre colores claros (amarillo, celeste...). Rediseño 2027: franjas y
// dorsales usan el color del equipo como fondo.
export function getContrastText(hex) {
  if (!isValidHex(hex)) return '#FFFFFF'
  return relativeLuminance(hex) > 0.45 ? '#0E0E10' : '#FFFFFF'
}

// true si el color es tan claro que casi no se distingue sobre el papel
// (#F6F6F4): para esos casos el contorno del dorsal usa tinta.
export function isTooLightForPaper(hex) {
  return isValidHex(hex) && relativeLuminance(hex) > 0.7
}

