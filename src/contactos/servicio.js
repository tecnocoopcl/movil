import { contextoContactos } from '../host.js'
import { sesion } from '../sesion.js'
import { crearLibreta } from '../vendor/contactos/main/libreta.js'
import { ordenarContactos } from '../vendor/contactos/shared/index.js'

/**
 * La libreta de espacio (ADR-051), con la copia para leer sin conexión en
 * localStorage. Los cambios van directo al pod: sin conexión no se guardan.
 */
const clave = (webId) => `movil:contactos:${webId}`

function leerCopia(webId) {
  try {
    const datos = JSON.parse(localStorage.getItem(clave(webId)))
    return Array.isArray(datos) ? datos : null
  } catch {
    return null
  }
}

function guardarCopia(webId, contactos) {
  // Una respuesta que llega después de salir no deja la copia de vuelta.
  if (sesion.info.webId !== webId || cerrada === webId) return
  try {
    localStorage.setItem(clave(webId), JSON.stringify(contactos))
  } catch {
    // Sin espacio: solo se pierde la lectura sin conexión.
  }
}

let actual = null
let cerrada = null

/** Una por cuenta: los cambios van en fila dentro de ella. */
export function libretaDe(webId) {
  if (actual?.webId !== webId) {
    let ctx = null
    cerrada = null
    actual = {
      webId,
      libreta: crearLibreta({
        // `getUrl` va siempre antes de usar el fetch.
        getUrl: async () => (ctx = await contextoContactos(webId)).url,
        getFetch: () => (url, init) => ctx.fetch(url, init),
        copia: { leer: async () => leerCopia(webId), guardar: async (c) => guardarCopia(webId, c) },
      }),
    }
  }
  return actual.libreta
}

/** Lo último que se vio, para mostrar algo mientras responde el pod. */
export function ultimaCopia(webId) {
  const contactos = leerCopia(webId)
  return contactos && ordenarContactos(contactos)
}

/** Al salir de la cuenta: en el teléfono no queda la libreta. */
export function olvidarContactos(webId) {
  cerrada = webId
  actual = null
  localStorage.removeItem(clave(webId))
}
