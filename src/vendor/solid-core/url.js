/**
 * Normalización de URLs para el broker de capacidades.
 *
 * Todo lo que entra aquí viene de una mini-app remota, así que se asume hostil.
 * Un fallo en este archivo equivale a que una app lea el pod entero.
 */
import { EspacioForbidden } from './errors.js'

// %2e = '.', %2f = '/', %5c = '\'.
//
// Se comprueban sobre la CADENA CRUDA, no sobre `url.pathname`, porque el parser
// WHATWG decodifica `%2e` y resuelve el traversal él mismo: para cuando existe el
// objeto URL, `apps/x/%2e%2e/y` ya se convirtió en `apps/y` y el chequeo llega
// tarde. El parser no es inseguro — resuelve igual que con `..` literales — pero
// se rechaza igualmente: una app que codifica sus separadores está haciendo algo
// que ninguna necesidad legítima explica, y autorizar una ruta distinta de la que
// la app escribió es justo la clase de discrepancia que oculta un bug.
//
// `%2f` y `%5c` sí sobreviven al parser, y son los peligrosos: el servidor podría
// decodificarlos y ver un separador donde el broker vio un nombre de recurso.
const ENCODED_SEPARATOR = /%(2e|2f|5c)/i

/**
 * @param {string} raw
 * @returns {URL} URL absoluta, https, sin fragmento, con los `..` ya resueltos
 * @throws {EspacioForbidden} si la URL no es representable de forma segura
 */
export function normalizeResourceUrl(raw) {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new EspacioForbidden('URL vacía')
  }
  if (raw.length > 2048) {
    throw new EspacioForbidden('URL demasiado larga')
  }

  // Solo la ruta: un %2F dentro de un valor de query es legítimo y frecuente.
  const rawPath = raw.split(/[?#]/, 1)[0]
  if (ENCODED_SEPARATOR.test(rawPath)) {
    throw new EspacioForbidden('separadores codificados en la ruta')
  }

  let url
  try {
    url = new URL(raw)
  } catch {
    throw new EspacioForbidden(`URL inválida: ${raw}`)
  }

  if (url.protocol !== 'https:') {
    throw new EspacioForbidden(`solo https, recibido ${url.protocol}`)
  }
  // `https://pods.tecnocooperativa.cl@evil.example/` tiene host `evil.example`.
  // `new URL` ya lo resuelve bien, pero credenciales en la URL no tienen ningún
  // uso legítimo aquí y sí sirven para confundir a un humano revisando logs.
  if (url.username || url.password) {
    throw new EspacioForbidden('credenciales en la URL')
  }
  if (url.pathname.includes('//')) {
    throw new EspacioForbidden('segmento vacío en la ruta')
  }

  // El fragmento nunca viaja en una petición HTTP; dejarlo solo crea
  // discrepancias entre lo que se autoriza y lo que se pide.
  url.hash = ''
  return url
}

/**
 * ¿`url` cuelga del contenedor `base`?
 *
 * `base` debe terminar en `/`. Esa barra es justamente lo que impide que
 * `apps/por-hacer-malicioso/` pase por estar bajo `apps/por-hacer`.
 *
 * @param {URL|string} url
 * @param {string} base href del contenedor, con barra final
 */
export function isUnder(url, base) {
  if (!base.endsWith('/')) {
    throw new TypeError(`el contenedor base debe terminar en "/": ${base}`)
  }
  const href = typeof url === 'string' ? url : url.href
  // El propio contenedor, con o sin barra: CSS redirige de uno a otro.
  if (href === base || href === base.slice(0, -1)) return true
  return href.startsWith(base)
}
