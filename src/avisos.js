import { contextoAvisos } from './host.js'
import { darLectura, quitarLectura } from './permiso.js'
import { sesion } from './sesion.js'

/**
 * Avisos del calendario con la app cerrada (ADR-052 de espacio).
 *
 * Los manda la API de la cooperativa, que lee el calendario del socio con su
 * propia identidad. Activarlos en este teléfono es: permiso para mostrar
 * notificaciones, suscribirse al servicio de push del navegador, darle lectura
 * a la API en el pod y registrar la suscripción. `public/sw.js` los muestra.
 */

const API = (import.meta.env.VITE_API_URL ?? 'https://api.tecnocooperativa.cl').replace(/\/+$/, '')
/** De quién son los avisos de este teléfono. */
const CLAVE = 'movil:avisos'

const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** 'activos' | 'inactivos' | 'bloqueados' | 'instalar' | 'no-disponible' */
export function estadoAvisos() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return esIOS() && !instalada() ? 'instalar' : 'no-disponible'
  }
  if (Notification.permission === 'denied') return 'bloqueados'
  return Notification.permission === 'granted' && localStorage.getItem(CLAVE) === sesion.info.webId ? 'activos' : 'inactivos'
}

const ERRORES = {
  401: 'Tu sesión venció. Sal y vuelve a entrar.',
  403: 'Tu cuenta no puede activar avisos.',
  409: 'La cooperativa no pudo leer tu calendario: el permiso no quedó dado.',
  503: 'Los avisos todavía no están habilitados en la cooperativa.',
}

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

async function suscribir(clavePublica) {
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

async function registrar(suscripcion, pod) {
  await pedir('/calendario/avisos', {
    pod,
    zona: Intl.DateTimeFormat().resolvedOptions().timeZone,
    suscripcion: suscripcion.toJSON(),
  })
  localStorage.setItem(CLAVE, sesion.info.webId)
}

/** Tiene que llamarse desde un toque: iOS solo pregunta así. */
export async function activarAvisos() {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('El teléfono no dio permiso para mostrar notificaciones.')
  }
  const { webId: servicio, clavePublica } = await pedir('/calendario/avisos')
  const suscripcion = await suscribir(clavePublica)
  const { pod, carpeta, calendarios, fetch } = await contextoAvisos()
  await darLectura({ carpeta, calendarios, servicio, webId: sesion.info.webId, fetch })
  await registrar(suscripcion, pod)
}

/** Con el último teléfono, la API deja también de poder leer el calendario. */
export async function desactivarAvisos() {
  const registro = await navigator.serviceWorker.getRegistration()
  const suscripcion = await registro?.pushManager.getSubscription()
  if (suscripcion) {
    const { telefonos } = await pedir('/calendario/avisos/baja', { endpoint: suscripcion.endpoint })
    if (telefonos === 0) {
      const { webId: servicio } = await pedir('/calendario/avisos')
      const { carpeta, calendarios, fetch } = await contextoAvisos()
      await quitarLectura({ carpeta, calendarios, servicio, webId: sesion.info.webId, fetch })
    }
    await suscripcion.unsubscribe()
  }
  localStorage.removeItem(CLAVE)
}

/**
 * Al salir de la cuenta: este teléfono ya no recibe sus avisos. Sin conexión
 * igual se borra la suscripción, y la API la olvida al primer rechazo.
 */
export async function olvidarAvisos() {
  if (estadoAvisos() !== 'activos') return
  try {
    await desactivarAvisos()
  } catch {
    const registro = await navigator.serviceWorker.getRegistration()
    await (await registro?.pushManager.getSubscription())?.unsubscribe()
    localStorage.removeItem(CLAVE)
  }
}

/**
 * Al abrir la app: el navegador puede haber cambiado la suscripción, y el
 * teléfono, la zona horaria. Registrarla de nuevo la pone al día.
 */
export async function ponerAlDiaAvisos() {
  if (estadoAvisos() !== 'activos') return
  const { clavePublica } = await pedir('/calendario/avisos')
  const suscripcion = await suscribir(clavePublica)
  const { pod } = await contextoAvisos()
  await registrar(suscripcion, pod)
}
