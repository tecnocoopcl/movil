// Al volver a una lista, dejarla donde estaba. El navegador lo intenta solo,
// pero antes de que la vista termine de cargar, cuando la página aún es corta.

const CLAVE = 'audioteca:desplazamiento'
const ESPERA = 3000

let posiciones = {}
let soltar = () => {}

const panel = () => document.querySelector('.movil__contenido')

function desplazarA(y) {
  const elemento = panel()
  if (elemento) elemento.scrollTop = y
  else window.scrollTo(0, y)
}

export function iniciarDesplazamiento() {
  try {
    posiciones = JSON.parse(sessionStorage.getItem(CLAVE)) ?? {}
  } catch {
    // Sin almacenamiento: se recuerda solo hasta recargar.
  }
  window.history.scrollRestoration = 'manual'
  const alSalir = () => {
    // Al recargar o volver desde otro sitio, que lo haga el navegador.
    window.history.scrollRestoration = 'auto'
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(posiciones))
    } catch {
      // Igual que arriba.
    }
  }
  const alMostrar = () => (window.history.scrollRestoration = 'manual')
  window.addEventListener('pagehide', alSalir)
  window.addEventListener('pageshow', alMostrar)
  return () => {
    soltar()
    window.removeEventListener('pagehide', alSalir)
    window.removeEventListener('pageshow', alMostrar)
  }
}

export function recordarPosicion(entrada) {
  soltar()
  posiciones[entrada] = Math.round(panel()?.scrollTop ?? window.scrollY)
}

export function irArriba() {
  desplazarA(0)
}

/** Vuelve a la posición de `entrada` y la mantiene mientras la vista carga, salvo que la persona se mueva. */
export function restaurarPosicion(entrada) {
  irArriba()
  const y = posiciones[entrada]
  if (!y || typeof ResizeObserver !== 'function') return
  const gestos = ['wheel', 'touchstart', 'pointerdown', 'keydown']
  const obs = new ResizeObserver(() => desplazarA(y))
  const plazo = setTimeout(() => soltar(), ESPERA)
  soltar = () => {
    obs.disconnect()
    clearTimeout(plazo)
    for (const g of gestos) window.removeEventListener(g, soltar)
    soltar = () => {}
  }
  for (const g of gestos) window.addEventListener(g, soltar, { passive: true })
  obs.observe(panel()?.firstElementChild ?? document.body)
}
