// Una imagen lenta o bloqueada (logo externo, foto subida) no debe dejar el
// botón de exportar trabado en "Generando..." para siempre — si no termina
// en un tiempo razonable, se corta y se avisa en vez de colgarse en silencio.
export function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      value => { clearTimeout(timer); resolve(value) },
      err => { clearTimeout(timer); reject(err) }
    )
  })
}
