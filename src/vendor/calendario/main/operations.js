import {
  createContainerAt,
  getContainedResourceUrlAll,
  getDatetime,
  getSolidDataset,
  getThing,
} from '@inrupt/solid-client'
import { COLORES, slugCalendario, validarEvento } from '../shared/eventos.js'
import { JSON_TYPE, calendarioAJson, calendarioDesdeJson, eventoAJson, eventoDesdeJson } from './json.js'

/**
 * Calendarios y eventos sobre el pod.
 *
 *   Aplicaciones/calendario/data/   ← raíz de los datos (ver ADR-017)
 *     personal/                     ← un calendario = un contenedor
 *       calendario.json             ← nombre y color
 *       3f2a….json                  ← un evento = un recurso
 *
 * Un calendario es un contenedor para que compartirlo sea compartir una
 * carpeta: el mismo `.acl` con `acl:default` que ya escribe Archivos
 * (ADR-009) cubre todos sus eventos, presentes y futuros.
 *
 * Un evento es un recurso para que dos dispositivos que editan eventos
 * distintos no choquen nunca, y para que el ETag de cada escritura
 * condicional proteja exactamente lo que el socio tenía abierto.
 *
 * `fetch` llega inyectado y ya autorizado por el broker, igual que en
 * escribir: aquí no se decide qué URL puede tocarse.
 */

export const META = 'calendario.json'
const DCTERMS_MODIFIED = 'http://purl.org/dc/terms/modified'
const CONCURRENCIA = 8

export class CalendarioError extends Error {
  constructor(name, message) {
    super(message)
    this.name = name
  }
}

const conflicto = () =>
  new CalendarioError(
    'CalendarioConflict',
    'El evento cambió en otro dispositivo desde que lo abriste. Se recargó el calendario; vuelve a intentarlo.',
  )

/** Mismo criterio que escribir: `createContainerAt`, porque un PUT a mano CSS lo rechaza con 409. */
export async function ensureContainer(containerUrl, { fetch }) {
  const res = await fetch(containerUrl, { method: 'HEAD' })
  if (res.ok) return
  if (res.status !== 404) {
    throw new CalendarioError('CalendarioFetchFailed', `No se pudo abrir ${containerUrl} (${res.status})`)
  }
  try {
    await createContainerAt(containerUrl, { fetch })
  } catch (err) {
    // Otra ventana pudo crearlo entre el HEAD y esto.
    const retry = await fetch(containerUrl, { method: 'HEAD' })
    if (!retry.ok) {
      throw new CalendarioError(
        'CalendarioFetchFailed',
        `No se pudo crear ${containerUrl}: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }
}

/** ¿`url` es un calendario —un contenedor hijo directo— de `raiz`? */
export function esCalendarioDe(raiz, url) {
  if (typeof url !== 'string' || !url.startsWith(raiz) || !url.endsWith('/')) return false
  const resto = url.slice(raiz.length, -1)
  return resto.length > 0 && !resto.includes('/')
}

/** ¿`url` es un evento dentro de un calendario de `raiz`? */
export function esEventoDe(raiz, url) {
  if (typeof url !== 'string' || url.endsWith('/') || url.endsWith(`/${META}`)) return false
  return esCalendarioDe(raiz, url.slice(0, url.lastIndexOf('/') + 1))
}

async function enParalelo(items, fn) {
  const resultados = Array.from({ length: items.length })
  let siguiente = 0
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++
      resultados[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCIA, items.length) }, trabajador))
  return resultados
}

// --- Calendarios -------------------------------------------------------------

async function leerMeta(calendarioUrl, indice, { fetch }) {
  const url = calendarioUrl + META
  const res = await fetch(url, { headers: { accept: JSON_TYPE } })
  const meta = res.ok ? calendarioDesdeJson(await res.text()) : null
  // Un contenedor sin metadatos —creado a mano desde Archivos, o con la
  // escritura de `calendario.json` cortada a medias— sigue siendo un
  // calendario: se muestra con su nombre de carpeta.
  const carpeta = decodeURIComponent(calendarioUrl.slice(0, -1).split('/').pop() ?? '')
  return {
    url: calendarioUrl,
    nombre: meta?.nombre || carpeta,
    color: meta?.color || COLORES[indice % COLORES.length],
  }
}

/**
 * Los calendarios del socio. La primera vez no hay ninguno y se crea
 * "Personal": un calendario vacío sin ningún sitio donde apuntar un evento
 * no le sirve a nadie.
 */
export async function listarCalendarios(raiz, { fetch }) {
  await ensureContainer(raiz, { fetch })
  const dataset = await getSolidDataset(raiz, { fetch })
  const contenedores = getContainedResourceUrlAll(dataset).filter((url) => esCalendarioDe(raiz, url))
  if (contenedores.length === 0) {
    return [await crearCalendario(raiz, { nombre: 'Personal', color: COLORES[0] }, { fetch })]
  }
  const calendarios = await enParalelo(contenedores, (url, i) => leerMeta(url, i, { fetch }))
  return calendarios.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }))
}

function validarDatosCalendario({ nombre, color }) {
  const limpio = typeof nombre === 'string' ? nombre.trim() : ''
  if (!limpio) throw new CalendarioError('CalendarioInvalid', 'El calendario necesita un nombre.')
  if (limpio.length > 100) throw new CalendarioError('CalendarioInvalid', 'Ese nombre es demasiado largo.')
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw new CalendarioError('CalendarioInvalid', 'Color inválido.')
  }
  return { nombre: limpio, color }
}

export async function crearCalendario(raiz, datos, { fetch }) {
  const { nombre, color } = validarDatosCalendario(datos)
  await ensureContainer(raiz, { fetch })
  const base = slugCalendario(nombre)
  let url = null
  for (let n = 1; n < 100 && !url; n++) {
    const candidato = `${raiz}${n === 1 ? base : `${base}-${n}`}/`
    const res = await fetch(candidato, { method: 'HEAD' })
    if (res.status === 404) url = candidato
  }
  if (!url) throw new CalendarioError('CalendarioExists', 'Ya hay demasiados calendarios con ese nombre.')

  await createContainerAt(url, { fetch })
  const res = await fetch(url + META, {
    method: 'PUT',
    headers: { 'content-type': JSON_TYPE, 'if-none-match': '*' },
    body: calendarioAJson({ nombre, color }),
  })
  if (!res.ok) throw new CalendarioError('CalendarioFetchFailed', `No se pudo crear el calendario (${res.status})`)
  return { url, nombre, color }
}

/**
 * Renombrar o cambiar el color sin condición: son metadatos que solo toca
 * esta pantalla, y el peor caso de pisarse es un color distinto.
 */
export async function actualizarCalendario(url, datos, { fetch }) {
  const { nombre, color } = validarDatosCalendario(datos)
  const res = await fetch(url + META, {
    method: 'PUT',
    headers: { 'content-type': JSON_TYPE },
    body: calendarioAJson({ nombre, color }),
  })
  if (!res.ok) throw new CalendarioError('CalendarioFetchFailed', `No se pudo guardar el calendario (${res.status})`)
  return { url, nombre, color }
}

/**
 * Borra un calendario con todos sus eventos. Un contenedor LDP no se puede
 * borrar mientras tenga algo dentro, así que se vacía primero.
 */
export async function borrarCalendario(url, { fetch }) {
  const dataset = await getSolidDataset(url, { fetch })
  const hijos = getContainedResourceUrlAll(dataset).filter((hijo) => !hijo.endsWith('/'))
  await enParalelo(hijos, async (hijo) => {
    const res = await fetch(hijo, { method: 'DELETE' })
    if (!res.ok && res.status !== 404) {
      throw new CalendarioError('CalendarioFetchFailed', `No se pudo borrar ${hijo} (${res.status})`)
    }
  })
  const res = await fetch(url, { method: 'DELETE' })
  if (!res.ok && res.status !== 404) {
    throw new CalendarioError(
      'CalendarioFetchFailed',
      res.status === 409
        ? 'El calendario tiene carpetas dentro que no son eventos; bórralas desde Archivos.'
        : `No se pudo borrar el calendario (${res.status})`,
    )
  }
}

// --- Eventos -------------------------------------------------------------

/**
 * Lee un evento con su ETag.
 *
 * @returns el evento, o null si el recurso no es un evento (un `.json`
 *   cualquiera dejado en la carpeta desde Archivos)
 */
export async function leerEvento(url, calendario, { fetch }) {
  const res = await fetch(url, { headers: { accept: JSON_TYPE } })
  if (res.status === 404) throw new CalendarioError('CalendarioNotFound', 'Ese evento ya no existe.')
  if (!res.ok) throw new CalendarioError('CalendarioFetchFailed', `No se pudo leer el evento (${res.status})`)
  const evento = eventoDesdeJson(await res.text(), url, calendario)
  return evento ? { ...evento, etag: res.headers.get('etag') } : null
}

/**
 * Los eventos de un calendario.
 *
 * Leer un calendario son N+1 peticiones —el listado y cada evento—, así que
 * `cache` (url → { modified, evento }) evita volver a bajar lo que no cambió
 * según el `dcterms:modified` del propio listado. La caché vive en main,
 * mientras dure la sesión; quien guarda o borra un evento lo saca de ella.
 *
 * @returns {Promise<{ eventos: object[], ilegibles: string[] }>}
 */
export async function listarEventos(calendario, { fetch, cache = new Map() }) {
  const dataset = await getSolidDataset(calendario, { fetch })
  const urls = getContainedResourceUrlAll(dataset).filter(
    (url) => !url.endsWith('/') && !url.endsWith(`/${META}`) && !url.endsWith('.acl'),
  )
  const ilegibles = []
  const eventos = await enParalelo(urls, async (url) => {
    const thing = getThing(dataset, url)
    const modified = thing ? getDatetime(thing, DCTERMS_MODIFIED)?.toISOString() ?? null : null
    const guardado = cache.get(url)
    if (guardado && modified && guardado.modified === modified) return guardado.evento
    try {
      const evento = await leerEvento(url, calendario, { fetch })
      if (evento && modified) cache.set(url, { modified, evento })
      return evento
    } catch {
      ilegibles.push(url)
      return null
    }
  })
  return { eventos: eventos.filter(Boolean), ilegibles }
}

function sinClavesDeTransporte(evento) {
  const { url: _url, etag: _etag, ...datos } = evento
  return datos
}

/**
 * Crea o guarda un evento.
 *
 * - Sin `url`: se crea con un nombre aleatorio e `If-None-Match: *`.
 * - Con `url` dentro de su calendario: `If-Match` con el ETag que se leyó,
 *   para no pisar lo que otro dispositivo haya cambiado mientras tanto.
 * - Con `url` en OTRO calendario (el socio lo cambió de calendario): se crea
 *   en el nuevo y después se borra el viejo, también condicionado. Si el
 *   borrado fallara, queda duplicado —nunca perdido—, que es el fallo menos
 *   malo de los dos posibles.
 *
 * Igual que en escribir, CSS no devuelve ETag al crear: se pide con un HEAD
 * para que el siguiente guardado pueda seguir siendo condicional.
 */
export async function guardarEvento(evento, { fetch }) {
  const check = validarEvento(evento)
  if (!check.ok) throw new CalendarioError('CalendarioInvalid', check.reason)
  const cuerpo = eventoAJson(evento)

  const mueve = evento.url && !evento.url.startsWith(evento.calendario)
  const crea = !evento.url || mueve
  const url = crea ? `${evento.calendario}${globalThis.crypto.randomUUID()}.json` : evento.url

  const headers = { 'content-type': JSON_TYPE }
  if (crea) headers['if-none-match'] = '*'
  else if (evento.etag) headers['if-match'] = evento.etag

  const res = await fetch(url, { method: 'PUT', headers, body: cuerpo })
  if (res.status === 412 || res.status === 409) throw conflicto()
  if (!res.ok) throw new CalendarioError('CalendarioFetchFailed', `No se pudo guardar el evento (${res.status})`)

  if (mueve) await borrarEvento(evento.url, { fetch, etag: evento.etag })

  const etag = res.headers.get('etag') ?? (await fetch(url, { method: 'HEAD' })).headers.get('etag')
  return { ...sinClavesDeTransporte(evento), url, etag }
}

export async function borrarEvento(url, { fetch, etag }) {
  const headers = etag ? { 'if-match': etag } : {}
  const res = await fetch(url, { method: 'DELETE', headers })
  if (res.status === 412) throw conflicto()
  if (!res.ok && res.status !== 404) {
    throw new CalendarioError('CalendarioFetchFailed', `No se pudo borrar el evento (${res.status})`)
  }
}
