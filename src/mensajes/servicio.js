import { contextoMensajes } from '../host.js'
import { sesion } from '../sesion.js'
import { crearAlmacen } from '../vendor/almacen/index.js'
import { findInbox } from '../vendor/archivos/vendor/espacio/inbox.js'
import { crearMensajes } from '../vendor/mensajes/main/servicio.js'
import { postActivity } from '../vendor/solid-core/ldn.js'
import { crearBuzon } from './buzon.js'
import { borrarDisco, discoDe } from './disco.js'

/**
 * Cablea Mensajes en el celular, como `services/mensajes.ts` en espacio: se lee
 * y se escribe en el teléfono, y el pod se pone al día aparte. Lo que se
 * escribe sin conexión sale al volver.
 *
 * Funciona mientras la app está a la vista. Con la app cerrada solo llega el aviso
 * de la API, si se activó (`src/avisos.js`), y el mensaje se trae al abrirla.
 */

/** Se espera el final de una ráfaga antes de respaldar. */
const TRAS_ESCRITURA_MS = 1_000
/** Con algo pendiente se insiste seguido; sin nada, solo se mira si hay algo nuevo. */
const REINTENTO_MS = 60_000
const PASADA_MS = 5 * 60_000
/** Los chats que se releen al entrar, por si su aviso se perdió o lo procesó el escritorio. */
const RECIENTES = 5

const oyentes = new Set()
/** `fn(canal, datos)`: `mensajes:cambio`, `mensajes:actualizado`, `mensajes:sin-buzon`, `estado` y `pasada`. */
export function escuchar(fn) {
  oyentes.add(fn)
  return () => oyentes.delete(fn)
}
function emitir(canal, datos) {
  for (const fn of oyentes) fn(canal, datos)
  if (canal === 'mensajes:cambio' || canal === 'mensajes:actualizado') void contar()
}

const almacenes = new Map()
let ajenos = []
let cuenta = null
let buzon = null

const contexto = async (webId) => (sesion.info.webId === webId ? contextoMensajes(webId, () => ajenos) : null)

export const mensajes = crearMensajes({
  getCuenta: () => cuenta,
  getAlmacen: (webId) => {
    if (!almacenes.has(webId)) almacenes.set(webId, crearAlmacen({ disco: discoDe(webId) }))
    return almacenes.get(webId)
  },
  getPod: contexto,
  setForeignChats: (raices) => (ajenos = raices),
  emitir,
  alLeer: () => void buzon?.limpiar().catch(() => {}),
  alEscribir: () => pronto(),
  // `false` si esa persona aún no tiene buzón.
  avisar: async (webId, actividad) => {
    const suyo = await findInbox(webId, { fetch: (url, init) => fetch(url, init) })
    if (!suyo) return false
    const ctx = await contexto(cuenta)
    if (!ctx) return false
    return postActivity(suyo, actividad, { post: ctx.avisar })
  },
})

/* ─────────────── Cuántos hay sin leer ─────────────── */

let sinLeer = 0
export const obtenerSinLeer = () => sinLeer
async function contar() {
  const { chats } = await mensajes.chats().catch(() => ({ chats: [] }))
  void cerrarLeidos(chats).catch(() => {})
  const total = chats.reduce((n, c) => n + (c.silenciado ? 0 : c.noLeidos), 0)
  if (total === sinLeer) return
  sinLeer = total
  emitir('estado')
}

/** Las notificaciones de chats ya leídos, aquí o en el escritorio, se quitan. */
async function cerrarLeidos(chats) {
  const registro = await navigator.serviceWorker?.getRegistration()
  const leidos = new Set(chats.filter((c) => !c.noLeidos).map((c) => `mensaje|${c.raiz}`))
  for (const n of (await registro?.getNotifications()) ?? []) if (leidos.has(n.tag)) n.close()
}

/* ─────────────── Sincronizar ─────────────── */

/** `listo`: ya se leyó el pod una vez desde que se abrió. `fallo`: el último intento no pudo. */
let estado = { listo: false, fallo: false }
export const obtenerEstado = () => estado
function fijarEstado(nuevo) {
  if (nuevo.listo === estado.listo && nuevo.fallo === estado.fallo) return
  estado = nuevo
  emitir('estado')
}

let ultima = 0
let ultimosRecientes = 0
async function pasada() {
  const [webId, suyo] = [cuenta, buzon]
  if (!webId) return
  ultima = Date.now()
  // Cada parte por su lado: sin buzón, los chats igual se sincronizan.
  const partes = [await Promise.allSettled([mensajes.sincronizar(webId)]), await Promise.allSettled([suyo.sondear()])].flat()
  if (webId !== cuenta) return
  for (const p of partes) if (p.status === 'rejected') console.warn(`Mensajes: ${p.reason?.message}`)
  const fallo = partes[0].status === 'rejected'
  fijarEstado({ listo: estado.listo || !fallo, fallo })
  // Un envío que el servidor rechazó solo cambia en la cola: la vista tiene que releerla.
  emitir('pasada')
  void contar()
}

// Una pasada a la vez; lo que se pida durante una corre al terminar.
let enCurso = null
let otra = false
export function sincronizar() {
  if (enCurso) {
    otra = true
    return enCurso
  }
  enCurso = (async () => {
    do {
      otra = false
      await pasada()
    } while (otra)
  })().finally(() => (enCurso = null))
  return enCurso
}

let reloj = null
function pronto() {
  reloj ??= setTimeout(() => {
    reloj = null
    void sincronizar()
  }, TRAS_ESCRITURA_MS)
}

async function siHaceFalta(espera) {
  if (!cuenta || document.visibilityState !== 'visible') return
  if (Date.now() - ultima >= espera || (await mensajes.pendiente(cuenta))) await sincronizar()
}

/** Al entrar a la lista: lo nuevo del buzón y los chats con movimiento más reciente. */
export async function alEntrar({ forzar = false } = {}) {
  if (!forzar && Date.now() - ultimosRecientes < REINTENTO_MS) return
  ultimosRecientes = Date.now()
  await sincronizar()
  const { chats } = await mensajes.chats()
  await Promise.allSettled(
    chats.slice(0, RECIENTES).map(async ({ raiz }) => {
      await mensajes.refrescar(raiz)
      emitir('mensajes:actualizado', raiz)
    }),
  )
}

/** Queda en el teléfono al instante, y sale sin esperar la próxima pasada. */
export async function enviar(raiz, texto, respuestaA) {
  await mensajes.enviar(raiz, texto, respuestaA)
  void sincronizar()
}

export async function reaccionar(raiz, url, emoji) {
  await mensajes.reaccionar(raiz, url, emoji)
  void sincronizar()
}

/** Los contactos de espacio, para el campo «Para». Sin ellos se escribe el nombre a mano. */
export async function leerContactos() {
  const ctx = await contexto(cuenta)
  const res = await ctx?.fetch(ctx.contactos, { headers: { accept: 'application/json' } })
  if (!res?.ok) return []
  const { contactos } = await res.json()
  return (Array.isArray(contactos) ? contactos : [])
    .filter((c) => typeof c?.nombre === 'string' && Array.isArray(c.webIds))
    .map((c) => ({ ...c, lora: [] }))
}

/* ─────────────── Cuenta ─────────────── */

export function iniciarMensajes(webId) {
  if (cuenta === webId) return
  cuenta = webId
  buzon = crearBuzon(webId, () => contexto(webId).then((c) => c ?? Promise.reject(new Error('Sin sesión.'))), mensajes)
  estado = { listo: false, fallo: false }
  ultimosRecientes = 0
  void contar()
  void sincronizar()
}

/** Al salir se borra la copia de este teléfono, salvo que tenga algo que no llegó al pod. */
export async function olvidarMensajes() {
  const webId = cuenta
  if (!webId) return
  if (await mensajes.sinEntregar(webId).catch(() => true)) await Promise.race([sincronizar(), new Promise((r) => setTimeout(r, 5_000))])
  const queda = await mensajes.sinEntregar(webId).catch(() => true)
  cuenta = null
  buzon = null
  clearTimeout(reloj)
  reloj = null
  ajenos = []
  sinLeer = 0
  mensajes.olvidar(webId)
  almacenes.delete(webId)
  if (!queda) await borrarDisco(webId).catch((err) => console.warn(`Mensajes: ${err.message}`))
}

setInterval(() => void siHaceFalta(PASADA_MS).catch(() => {}), REINTENTO_MS)
document.addEventListener('visibilitychange', () => void siHaceFalta(REINTENTO_MS).catch(() => {}))
// El service worker recibió un aviso con la app abierta: no se espera la próxima pasada.
navigator.serviceWorker?.addEventListener('message', (e) => e.data?.mensajeNuevo && cuenta && void sincronizar())
window.addEventListener('online', () => void siHaceFalta(0).catch(() => {}))
