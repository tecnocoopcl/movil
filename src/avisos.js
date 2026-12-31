import { contextoAvisos, contextoMensajes } from './host.js'
import { escuchar, mensajes, obtenerEstado } from './mensajes/servicio.js'
import { darLectura, quitarLectura } from './permiso.js'
import { sesion } from './sesion.js'

/**
 * Avisos con la app cerrada: del calendario (ADR-052 de espacio) y de Mensajes.
 *
 * Los manda la API de la cooperativa. Activarlos en este teléfono es: permiso
 * para mostrar notificaciones, suscribirse al servicio de push del navegador y
 * registrar la suscripción. Para el calendario, además, la API lo lee con su
 * propia identidad y hay que darle lectura en el pod; de los mensajes se entera
 * por el servidor de pods (`docs/notificaciones.md`). `public/sw.js` los muestra.
 *
 * El teléfono tiene una sola suscripción para los dos: se suelta con el último.
 */

const API = (import.meta.env.VITE_API_URL ?? 'https://api.tecnocooperativa.cl').replace(/\/+$/, '')
/** Para cada uno: dónde se anota de quién son en este teléfono, y su ruta en la API. */
const TIPOS = {
  calendario: { clave: 'movil:avisos', ruta: '/calendario/avisos' },
  mensajes: { clave: 'movil:avisos-mensajes', ruta: '/mensajes/avisos' },
}

const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** 'activos' | 'inactivos' | 'bloqueados' | 'instalar' | 'no-disponible' */
export function estadoAvisos(tipo) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return esIOS() && !instalada() ? 'instalar' : 'no-disponible'
  }
  if (Notification.permission === 'denied') return 'bloqueados'
  return Notification.permission === 'granted' && localStorage.getItem(TIPOS[tipo].clave) === sesion.info.webId ? 'activos' : 'inactivos'
}
const activos = () => Object.keys(TIPOS).filter((tipo) => estadoAvisos(tipo) === 'activos')

const ERRORES = {
  401: 'Tu sesión venció. Sal y vuelve a entrar.',
  403: 'Tu cuenta no puede activar avisos.',
  409: 'La cooperativa no pudo leer tu calendario: el permiso no quedó dado.',
  503: 'Estos avisos todavía no están habilitados en la cooperativa.',
}
// Antes de publicar la parte de la API, la ruta no existe.
ERRORES[404] = ERRORES[503]

async function pedir(ruta, cuerpo) {
  let res
  try {
    res = cuerpo
      ? await sesion.fetchApi(`${API}${ruta}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(cuerpo),
        })
      : await fetch(`${API}${ruta}`)
  } catch (err) {
    if (err instanceof TypeError) throw new Error('No se pudo contactar a la cooperativa.')
    throw err
  }
  if (!res.ok) throw new Error(ERRORES[res.status] ?? `La cooperativa no respondió bien (${res.status}).`)
  return res.json()
}

const bytes = (base64url) =>
  Uint8Array.from(atob(base64url.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

async function hacerSuscripcion(clavePublica) {
  // `ready` no termina nunca si no hay service worker (en desarrollo).
  if (!(await navigator.serviceWorker.getRegistration())) throw new Error('Los avisos solo funcionan en la app publicada.')
  const { pushManager } = await navigator.serviceWorker.ready
  const clave = bytes(clavePublica)
  const actual = await pushManager.getSubscription()
  if (actual) {
    const suya = new Uint8Array(actual.options.applicationServerKey ?? [])
    if (suya.length === clave.length && suya.every((b, i) => b === clave[i])) return actual
    // Hecha con otra clave: el servicio de push rechazaría los avisos.
    await actual.unsubscribe()
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave })
}

// De a una: al abrir la app, los dos tipos se ponen al día a la vez.
let turno = Promise.resolve()
function suscribir(clavePublica) {
  const esta = turno.then(() => hacerSuscripcion(clavePublica))
  turno = esta.catch(() => {})
  return esta
}

const suscripcionActual = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()

async function registrar(tipo, datos) {
  const { webId } = sesion.info
  await pedir(TIPOS[tipo].ruta, datos)
  localStorage.setItem(TIPOS[tipo].clave, webId)
}

/* ─────────────── Mensajes ─────────────── */

const leerSilenciados = async () => (await mensajes.chats()).chats.filter((c) => c.silenciado).map((c) => c.raiz).sort()

/** Lo que la API ya sabe de este teléfono, para no repetirlo en cada pasada. */
let registrado = null

async function registrarMensajes(clavePublica) {
  const { webId } = sesion.info
  const silenciados = await leerSilenciados()
  const este = JSON.stringify([webId, silenciados])
  if (registrado === este) return
  const suscripcion = await suscribir(clavePublica ?? (await pedir(TIPOS.mensajes.ruta)).clavePublica)
  const { raiz } = await contextoMensajes(webId)
  await registrar('mensajes', { pod: raiz, suscripcion: suscripcion.toJSON(), silenciados })
  registrado = este
}

// Un chat puede silenciarse aquí o en el escritorio; se mira tras leer el pod.
let alDia = null
escuchar((canal) => {
  if (canal !== 'pasada' && canal !== 'mensajes:cambio') return
  if (alDia || !obtenerEstado().listo || estadoAvisos('mensajes') !== 'activos') return
  alDia = registrarMensajes()
    .catch((err) => console.warn(`Avisos: ${err.message}`))
    .finally(() => (alDia = null))
})

/* ─────────────── Activar y desactivar ─────────────── */

/** Tiene que llamarse desde un toque: iOS solo pregunta así. */
export async function activarAvisos(tipo) {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('El teléfono no dio permiso para mostrar notificaciones.')
  }
  const { webId: servicio, clavePublica } = await pedir(TIPOS[tipo].ruta)
  if (tipo === 'mensajes') {
    registrado = null
    await registrarMensajes(clavePublica)
    return
  }
  const suscripcion = await suscribir(clavePublica)
  const { pod, carpeta, calendarios, fetch } = await contextoAvisos()
  await darLectura({ carpeta, calendarios, servicio, webId: sesion.info.webId, fetch })
  await registrar('calendario', deCalendario(pod, suscripcion))
}

const deCalendario = (pod, suscripcion) => ({
  pod,
  zona: Intl.DateTimeFormat().resolvedOptions().timeZone,
  suscripcion: suscripcion.toJSON(),
})

/** Con el último teléfono, la API deja también de poder leer el calendario. */
export async function desactivarAvisos(tipo) {
  // Si no, una puesta al día a medio camino lo volvería a registrar.
  await alDia
  const suscripcion = await suscripcionActual()
  if (suscripcion) {
    const { telefonos } = await pedir(`${TIPOS[tipo].ruta}/baja`, { endpoint: suscripcion.endpoint })
    if (tipo === 'calendario' && telefonos === 0) {
      const { webId: servicio } = await pedir(TIPOS.calendario.ruta)
      const { carpeta, calendarios, fetch } = await contextoAvisos()
      await quitarLectura({ carpeta, calendarios, servicio, webId: sesion.info.webId, fetch })
    }
  }
  localStorage.removeItem(TIPOS[tipo].clave)
  if (tipo === 'mensajes') registrado = null
  if (activos().length === 0) await suscripcion?.unsubscribe()
}

/**
 * Al salir de la cuenta: este teléfono ya no recibe sus avisos. Sin conexión
 * igual se borra la suscripción, y la API la olvida al primer rechazo.
 */
export async function olvidarAvisos() {
  const tipos = activos()
  if (tipos.length === 0) return
  for (const tipo of tipos) {
    await desactivarAvisos(tipo).catch(() => localStorage.removeItem(TIPOS[tipo].clave))
  }
  registrado = null
  await (await suscripcionActual())?.unsubscribe()
  const registro = await navigator.serviceWorker.getRegistration()
  for (const n of (await registro?.getNotifications()) ?? []) n.close()
}

/**
 * Al abrir la app: el navegador puede haber cambiado la suscripción, y el
 * teléfono, la zona horaria. Registrarla de nuevo la pone al día. Los de
 * mensajes se ponen al día solos, tras leer los chats.
 */
export async function ponerAlDiaAvisos() {
  if (estadoAvisos('calendario') !== 'activos') return
  const { clavePublica } = await pedir(TIPOS.calendario.ruta)
  const suscripcion = await suscribir(clavePublica)
  const { pod } = await contextoAvisos()
  await registrar('calendario', deCalendario(pod, suscripcion))
}
