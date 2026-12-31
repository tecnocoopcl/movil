import { getPodUrlAll } from '@inrupt/solid-client'
import { EspacioForbidden, isUnder, normalizeResourceUrl } from './vendor/solid-core/index.js'
import { crearServicioCalendario } from './vendor/calendario/main/servicio.js'
import { sesion } from './sesion.js'
import { enLosPods } from './vendor/solid-core/cooperativa.js'

/**
 * `window.__espacioHost` en el celular: lo mismo que el preload expone en
 * escritorio, pero sin proceso main. Las vistas no notan la diferencia.
 *
 * Cada app recibe un fetch acotado a sus carpetas del pod, como hace el
 * broker de escritorio con `localAppFetch`: el calendario solo toca
 * `Aplicaciones/calendario/`; notas, `Documentos/` y `Aplicaciones/notas/`;
 * música, `Aplicaciones/musica/`; contactos, solo su archivo; y mensajes, `Aplicaciones/mensajes/` más lo
 * que se dice en `contextoMensajes`. Archivos es la excepción: administra todo el
 * pod, igual que en espacio, donde es parte del escritorio y no una mini-app.
 * Aquí no hay un proceso aparte que guarde el token, así que este límite
 * protege de errores de la propia app, no de código hostil en la página.
 */

let pod = null
let podDe = null
/** Todos los pods del socio, el principal primero. */
let pods = []

/** Raíz del pod: el `pim:storage` del perfil que contiene al WebID, o el primero. */
async function raizDelPod() {
  const webId = sesion.info.webId
  if (!sesion.info.isLoggedIn || !webId) throw new Error('Sin sesión: no se sabe dónde está tu pod.')
  if (podDe === webId && pod) return pod
  const declarados = await getPodUrlAll(webId, { fetch: sesion.fetch })
  const todos = [...new Set(declarados.map((u) => (u.endsWith('/') ? u : `${u}/`)))]
  if (todos.length === 0) throw new Error(`El perfil ${webId} no declara pim:storage: no se sabe dónde está tu pod.`)
  pod = todos.find((p) => isUnder(webId, p)) ?? todos[0]
  pods = [pod, ...todos.filter((p) => p !== pod)]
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

/** Archivos: el socio y sus pods, el principal primero. */
export async function contextoArchivos() {
  await raizDelPod()
  return { webId: podDe, pods }
}

/**
 * El fetch de Archivos: cualquier recurso del servidor de pods, porque también
 * abre lo que comparten otros socios. Un enlace de un documento o un aviso del
 * buzón pueden apuntar a otro lado, y ahí la sesión no se manda.
 */
export async function fetchArchivos(input, init) {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!enLosPods(url)) throw new EspacioForbidden(`${url} está fuera del servidor de pods.`)
  return sesion.fetch(url, conEtagsFuertes(init))
}

/** El archivo de mensajes de un día, lo único que se escribe en un chat ajeno. */
const ARCHIVO_DEL_DIA = /\/\d{4}\/\d{2}\/\d{2}\/chat\.ttl$/
/** Sin esto, una red que no responde dejaría detenida la sincronización. */
const ESPERA_MS = 30_000

const conEspera = (init) => ({ ...init, signal: init?.signal ?? AbortSignal.timeout(ESPERA_MS) })
const noEsAcl = (url) => !url.pathname.endsWith('.acl')

/**
 * Mensajes: los chats propios están en `Aplicaciones/mensajes/`; los ajenos,
 * en el pod de quien los creó. De esos (`ajenos()`, las raíces de la lista del
 * socio) se lee todo y solo se anexa al archivo de cada día, igual que en el
 * broker de espacio. Además, el buzón propio (leer y borrar), dejar avisos en
 * el de otro socio (solo POST) y leer los contactos.
 *
 * Todo deja de responder si cambia la cuenta: nada va al pod de otra.
 */
export async function contextoMensajes(webId, ajenos = () => []) {
  const vigente = () => sesion.info.webId === webId
  const raiz = await raizDelPod()
  if (!vigente()) throw new Error('Cambió la cuenta.')
  const app = new URL('Aplicaciones/mensajes/', raiz).href
  const contactos = new URL('Aplicaciones/contactos/contactos.json', raiz).href

  const pedir = (permitido) => async (input, init) => {
    if (!vigente()) throw new Error('Cambió la cuenta.')
    const url = normalizeResourceUrl(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const metodo = (init?.method ?? 'GET').toUpperCase()
    if (!enLosPods(url.href) || !permitido(url, metodo)) throw new EspacioForbidden(`Mensajes no puede tocar ${url.href}`)
    return sesion.fetch(url.href, conEspera(conEtagsFuertes(init)))
  }
  const lee = (metodo) => metodo === 'GET' || metodo === 'HEAD'

  return {
    raiz,
    base: app,
    contactos,
    fetch: pedir((url, metodo) => {
      if (isUnder(url.href, app)) return true
      if (url.href === contactos) return lee(metodo)
      if (!noEsAcl(url) || !ajenos().some((chat) => isUnder(url.href, chat))) return false
      return lee(metodo) || (metodo === 'PATCH' && ARCHIVO_DEL_DIA.test(url.pathname))
    }),
    fetchBuzon: (buzon) =>
      pedir((url, metodo) => isUnder(url.href, buzon) && noEsAcl(url) && (lee(metodo) || (metodo === 'DELETE' && url.href !== buzon))),
    avisar: (buzon, cuerpo, tipo) =>
      pedir((_url, metodo) => metodo === 'POST')(buzon, { method: 'POST', headers: { 'content-type': tipo }, body: cuerpo }),
  }
}

/** Contactos: un solo archivo, que se lee y se escribe entero (nunca se borra). */
export async function contextoContactos(webId) {
  const raiz = await raizDelPod()
  const url = new URL('Aplicaciones/contactos/contactos.json', raiz).href
  return {
    url,
    fetch: async (pedida, init) => {
      if (sesion.info.webId !== webId || podDe !== webId) throw new Error('Cambió la cuenta.')
      if (pedida !== url || !['GET', 'PUT'].includes(init?.method ?? 'GET')) throw new EspacioForbidden(`Contactos no puede tocar ${pedida}`)
      try {
        return await sesion.fetch(url, conEspera(conEtagsFuertes(init)))
      } catch (err) {
        if (err instanceof TypeError || err?.name === 'TimeoutError') throw new Error('No se pudo conectar con tu pod. Intenta de nuevo.', { cause: err })
        throw err
      }
    },
  }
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
  pods = []
  carpetaCalendario = null
}
