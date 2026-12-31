import { getPodUrlAll } from '@inrupt/solid-client'
import { EspacioForbidden, isUnder, normalizeResourceUrl } from './vendor/solid-core/index.js'
import { crearServicioCalendario } from './vendor/calendario/main/servicio.js'
import { sesion } from './sesion.js'

/**
 * `window.__espacioHost` en el celular: lo mismo que el preload expone en
 * escritorio, pero sin proceso main. Las vistas no notan la diferencia.
 *
 * Cada app recibe un fetch acotado a sus carpetas del pod, como hace el
 * broker de escritorio con `localAppFetch`: el calendario solo toca
 * `Aplicaciones/calendario/`; notas, `Documentos/` y `Aplicaciones/notas/`; y
 * música, `Aplicaciones/musica/`.
 * Aquí no hay un proceso aparte que guarde el token, así que este límite
 * protege de errores de la propia app, no de código hostil en la página.
 */

let pod = null
let podDe = null

/** Raíz del pod: el `pim:storage` del perfil que contiene al WebID, o el primero. */
async function raizDelPod() {
  const webId = sesion.info.webId
  if (!sesion.info.isLoggedIn || !webId) throw new Error('Sin sesión: no se sabe dónde está tu pod.')
  if (podDe === webId && pod) return pod
  const declarados = await getPodUrlAll(webId, { fetch: sesion.fetch })
  const pods = [...new Set(declarados.map((u) => (u.endsWith('/') ? u : `${u}/`)))]
  if (pods.length === 0) throw new Error(`El perfil ${webId} no declara pim:storage: no se sabe dónde está tu pod.`)
  pod = pods.find((p) => isUnder(webId, p)) ?? pods[0]
  podDe = webId
  return pod
}

/**
 * CSS compara `If-Match` en forma fuerte, y Cloudflare debilita el ETag al
 * comprimir (ver apps/shell/electron/etag.ts). El navegador también pide
 * gzip, así que aquí pasa lo mismo.
 */
function conEtagsFuertes(init) {
  if (!init?.headers) return init
  const headers = new Headers(init.headers)
  let cambio = false
  for (const nombre of ['if-match', 'if-none-match']) {
    const valor = headers.get(nombre)
    if (valor && /(^|,\s*)W\//.test(valor)) {
      headers.set(nombre, valor.replace(/(^|,\s*)W\//g, '$1'))
      cambio = true
    }
  }
  return cambio ? { ...init, headers } : init
}

/** fetch con la sesión, solo dentro de `carpetas` (ya resueltas). */
function fetchAcotado(carpetas, app) {
  return async (input, init) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const url = normalizeResourceUrl(raw)
    if (!carpetas.some((c) => isUnder(url.href, c))) throw new EspacioForbidden(`${app} no puede tocar ${url.href}`)
    return sesion.fetch(url.href, conEtagsFuertes(init))
  }
}

const appUrl = async () => new URL('Aplicaciones/calendario/', await raizDelPod()).href

// El servicio pide el fetch de forma síncrona; la carpeta se resuelve antes
// de cada llamada (getRootUrl/getAppUrl van primero) y queda aquí.
let carpetaCalendario = null
const calendario = crearServicioCalendario({
  getAppUrl: async () => (carpetaCalendario = await appUrl()),
  getRootUrl: async () => new URL('data/', (carpetaCalendario = await appUrl())).href,
  getFetch: () => {
    if (!carpetaCalendario) throw new EspacioForbidden('El pod aún no está resuelto.')
    return fetchAcotado([carpetaCalendario], 'El calendario')
  },
})

/**
 * Notas: las notas son documentos del socio (`Documentos/`, se ven también
 * en Archivos y en escribir) y lo de la app va aparte, en
 * `Aplicaciones/notas/`. Las mismas carpetas que declara su manifiesto en
 * espacio (packages/catalog/apps/notas.json).
 */
export async function contextoNotas() {
  const raiz = await raizDelPod()
  const documentos = new URL('Documentos/', raiz).href
  const app = new URL('Aplicaciones/notas/', raiz).href
  return { documentos, app, fetch: fetchAcotado([documentos, app], 'Notas') }
}

/**
 * Música: la biblioteca de quien escucha (playlists y favoritos). El catálogo
 * y los audios son públicos y se leen sin sesión. `vieja` es donde estaba
 * antes de la convención de carpetas de espacio: se copia una vez.
 */
export async function contextoMusica() {
  const raiz = await raizDelPod()
  const app = new URL('Aplicaciones/musica/', raiz).href
  const vieja = new URL('apps/musica/', raiz).href
  return { app, vieja, fetch: fetchAcotado([app, vieja], 'Música') }
}

/**
 * Para los avisos: dónde está el calendario y un fetch que alcanza sus
 * permisos. Sin permisos propios, los hereda de más arriba, así que hay que
 * poder leer (no escribir) los `.acl` del resto del pod.
 */
export async function contextoAvisos() {
  const raiz = await raizDelPod()
  const carpeta = new URL('Aplicaciones/calendario/data/', raiz).href
  const leido = await calendario.cargar()
  if (!leido.ok) throw new Error(leido.error.message)
  return {
    pod: raiz,
    carpeta,
    calendarios: leido.value.calendarios.map((c) => c.url),
    fetch: async (input, init) => {
      const url = normalizeResourceUrl(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      const soloLee = ['GET', 'HEAD'].includes((init?.method ?? 'GET').toUpperCase())
      if (!isUnder(url.href, soloLee ? raiz : carpeta)) throw new EspacioForbidden(`Los avisos no pueden tocar ${url.href}`)
      return sesion.fetch(url.href, conEtagsFuertes(init))
    },
  }
}

export function instalarHost() {
  window.__espacioHost = { calendario }
}

export function olvidarPod() {
  pod = null
  podDe = null
  carpetaCalendario = null
}
