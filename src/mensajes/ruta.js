/**
 * Lo que se ve, en el hash de `/mensajes`: la lista, `#nuevo` o `#c=<raíz del
 * chat>`. En el hash y no en la ruta, para que la dirección de un chat no viaje
 * al servidor de la página al recargar.
 */
const RAIZ = '/mensajes'

/** `{ vista: 'lista' | 'nuevo' | 'chat', raiz? }`, o `null` si se está en otra app. */
export function leerRuta() {
  if (window.location.pathname.replace(/\/$/, '') !== RAIZ) return null
  const hash = window.location.hash.slice(1)
  if (hash === 'nuevo') return { vista: 'nuevo' }
  if (hash.startsWith('c=')) {
    try {
      return { vista: 'chat', raiz: decodeURIComponent(hash.slice(2)) }
    } catch {
      // Una dirección rota: se abre la lista.
    }
  }
  return { vista: 'lista' }
}

function direccionDe({ vista, raiz }) {
  if (vista === 'nuevo') return `${RAIZ}#nuevo`
  return vista === 'chat' ? `${RAIZ}#c=${encodeURIComponent(raiz)}` : RAIZ
}

/** `reemplazar`: del formulario al chat recién creado, para que «atrás» no vuelva al formulario. */
export function irA(ruta, { reemplazar = false } = {}) {
  const destino = direccionDe(ruta)
  if (reemplazar) window.history.replaceState(window.history.state, '', destino)
  else if (destino !== window.location.pathname + window.location.hash) {
    window.history.pushState({ desdeLista: leerRuta()?.vista === 'lista' }, '', destino)
  }
  window.dispatchEvent(new PopStateEvent('popstate'))
}

/** A la lista: con «atrás» si se vino de ella, para no llenar el historial. */
export function volver() {
  if (window.history.state?.desdeLista) window.history.back()
  else irA({ vista: 'lista' })
}
