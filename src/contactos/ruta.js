/**
 * Lo que se ve, en el hash de `/contactos`: la lista, `#nuevo`, `#c=<id>` o
 * `#editar=<id>`. Como en Mensajes, para que no viaje al servidor de la página.
 */
const RAIZ = '/contactos'

/** `{ vista: 'lista' | 'nuevo' | 'ficha' | 'editar', id? }`, o `null` si se está en otra app. */
export function leerRuta() {
  if (window.location.pathname.replace(/\/$/, '') !== RAIZ) return null
  const hash = window.location.hash.slice(1)
  if (hash === 'nuevo') return { vista: 'nuevo' }
  const m = /^(c|editar)=(.+)$/.exec(hash)
  if (m) {
    try {
      return { vista: m[1] === 'c' ? 'ficha' : 'editar', id: decodeURIComponent(m[2]) }
    } catch {
      // Una dirección rota: se abre la lista.
    }
  }
  return { vista: 'lista' }
}

function direccionDe({ vista, id }) {
  if (vista === 'nuevo') return `${RAIZ}#nuevo`
  if (vista === 'lista') return RAIZ
  return `${RAIZ}#${vista === 'ficha' ? 'c' : 'editar'}=${encodeURIComponent(id)}`
}

/** `reemplazar`: del formulario a la ficha recién creada, para que «atrás» no vuelva al formulario. */
export function irA(ruta, { reemplazar = false } = {}) {
  const destino = direccionDe(ruta)
  if (reemplazar) window.history.replaceState(window.history.state, '', destino)
  else if (destino !== window.location.pathname + window.location.hash) {
    window.history.pushState({ desdeContactos: leerRuta() !== null }, '', destino)
  }
  window.dispatchEvent(new PopStateEvent('popstate'))
}

/** Con «atrás» si se vino de otra pantalla de Contactos; si se abrió directo, a `ruta`. */
export function volver(ruta = { vista: 'lista' }) {
  if (window.history.state?.desdeContactos) window.history.back()
  else irA(ruta, { reemplazar: true })
}
