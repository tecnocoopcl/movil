import { randomUUID } from '../../almacen/nodo.js'
import { idMensaje, limpiarTexto, rutaDia } from '../shared/index.js'
import { N3_PATCH, TURTLE, aclDeChat, contenidosDe, diaDesdeTurtle, indexATurtle, indexDesdeTurtle, parcheMensaje, parcheReaccion } from './rdf.js'

/**
 * Operaciones de Mensajes sobre el pod. Como el resto de los paquetes, toda la
 * E/S llega inyectada (`fetch` ya autorizado por el broker).
 */

export class MensajesError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'MensajesError'
    this.status = status
  }
}

/** URL del ACL de un recurso, por su cabecera `Link: <…>; rel="acl"`. */
async function aclUrlDe(url, { fetch }) {
  const res = await fetch(url, { method: 'HEAD' })
  const link = res.headers.get('link') ?? ''
  const m = /<([^>]+)>\s*;\s*rel="?acl"?/i.exec(link)
  if (!m) throw new MensajesError('El servidor no anuncia dónde está el ACL del chat.')
  return new URL(m[1], url).href
}

async function poner(url, cuerpo, { fetch }, tipo = TURTLE) {
  const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': tipo }, body: cuerpo })
  if (!res.ok) throw new MensajesError(`No se pudo guardar ${url} (${res.status}).`)
}

/** Raíz de un chat a partir de la URL de su canal (`…/index.ttl#this`). `null` si no tiene la forma. */
export function raizDeCanal(objeto) {
  try {
    const url = new URL(objeto)
    if (url.protocol !== 'https:' || !url.pathname.endsWith('/index.ttl')) return null
    return `${url.origin}${url.pathname.slice(0, -'index.ttl'.length)}`
  } catch {
    return null
  }
}

/** Crea un chat en el pod propio: `index.ttl` y el ACL con los participantes. */
export async function crearChat({ raizDatos, yo, participantes, titulo, ahora = new Date() }, { fetch }) {
  const todos = [...new Set([yo, ...participantes])]
  const raiz = `${raizDatos}chats/${randomUUID()}/`
  const creado = ahora.toISOString()
  const datos = { raiz, ...(titulo ? { titulo } : {}), dueno: yo, creado, participantes: todos }
  await poner(`${raiz}index.ttl`, indexATurtle(datos), { fetch })
  await poner(await aclUrlDe(raiz, { fetch }), aclDeChat(raiz, yo, todos), { fetch })
  return datos
}

/** Lee el canal de un chat. `null` si no existe o no es un chat. */
export async function leerChat(raiz, { fetch }) {
  const url = `${raiz}index.ttl`
  const res = await fetch(url, { headers: { Accept: TURTLE } })
  if (!res.ok) return null
  const datos = indexDesdeTurtle(await res.text(), url)
  return datos ? { raiz, ...(datos.titulo ? { titulo: datos.titulo } : {}), dueno: datos.dueno, creado: datos.creado, participantes: datos.participantes } : null
}

/** Agrega gente al chat (solo su dueño puede: reescribe el canal y el ACL). */
export async function agregarParticipantes(chat, nuevos, { fetch }) {
  const participantes = [...new Set([...chat.participantes, ...nuevos])]
  const actualizado = { ...chat, participantes }
  await poner(`${chat.raiz}index.ttl`, indexATurtle(actualizado), { fetch })
  await poner(await aclUrlDe(chat.raiz, { fetch }), aclDeChat(chat.raiz, chat.dueno, participantes), { fetch })
  return actualizado
}

/**
 * Fija id, día y hora de un mensaje. Se hace al enviarlo y no al escribirlo:
 * uno escrito sin internet entra al chat por el día en que llega, que es donde
 * los demás miran, y no queda atrás de lo que ya leyeron.
 */
export function sellarMensaje(chat, texto, yo, { ahora = new Date(), azar = Math.random, respuestaA } = {}) {
  const contenido = limpiarTexto(texto)
  if (!contenido) throw new MensajesError('El mensaje está vacío.')
  const dia = `${chat.raiz}${rutaDia(ahora)}`
  const id = idMensaje(ahora, azar)
  return { id, url: `${dia}#${id}`, creado: ahora.toISOString(), autor: yo, contenido, ...(respuestaA ? { respuestaA } : {}) }
}

/** Como `sellarMensaje`: va en el archivo de hoy, que es el que los demás releen. `emoji: null` la quita. */
export function sellarReaccion(chat, { reaccionA, emoji }, yo, { ahora = new Date(), azar = Math.random } = {}) {
  const dia = `${chat.raiz}${rutaDia(ahora)}`
  const id = idMensaje(ahora, azar).replace('Msg', 'React')
  return { id, url: `${dia}#${id}`, creado: ahora.toISOString(), autor: yo, reaccionA, emoji }
}

const diaDe = (mensaje) => mensaje.url.split('#')[0]

/** Escribe un mensaje o una reacción ya sellados en el archivo de su día con un PATCH de solo inserciones. */
export async function enviarMensaje(chat, mensaje, { fetch }) {
  const dia = diaDe(mensaje)
  const res = await fetch(dia, {
    method: 'PATCH',
    headers: { 'Content-Type': N3_PATCH },
    body: mensaje.reaccionA ? parcheReaccion({ ...mensaje, dia }) : parcheMensaje({ ...mensaje, canal: `${chat.raiz}index.ttl#this`, dia }),
  })
  if (!res.ok) throw new MensajesError(`No se pudo enviar el mensaje (${res.status}).`, res.status)
}

/** ¿Llegó un envío del que no se supo la respuesta? Evita mandarlo dos veces. */
export async function yaLlego(mensaje, { fetch }) {
  return (await leerDia(diaDe(mensaje), { fetch })).some((m) => m.id === mensaje.id)
}

/** El texto de un recurso, o `null` si no existe. Otra respuesta es un error, no un chat vacío. */
async function leerTurtle(url, { fetch }) {
  const res = await fetch(url, { headers: { Accept: TURTLE } })
  if (res.status === 404) return null
  if (!res.ok) throw new MensajesError(`No se pudo leer el chat (${res.status}).`, res.status)
  return res.text()
}

export async function leerDia(url, { fetch }) {
  const texto = await leerTurtle(url, { fetch })
  return texto === null ? [] : diaDesdeTurtle(texto, url)
}

async function hijos(url, patron, { fetch }) {
  const texto = await leerTurtle(url, { fetch })
  if (texto === null) return []
  return contenidosDe(texto, url)
    .filter((u) => patron.test(u.slice(url.length)))
    .sort()
    .reverse()
}

/** Sin volver más atrás que esto para empalmar con lo que ya está en el equipo. */
const MAX_DIAS = 60

/**
 * Los archivos de los últimos `n` días con mensajes, el más reciente primero.
 * Con `hasta` (un día ya conocido) sigue hasta alcanzarlo, para no dejar un
 * hueco en medio de la conversación.
 */
export async function ultimosDias(raiz, n, { fetch, hasta }) {
  const dias = []
  for (const anio of await hijos(raiz, /^\d{4}\/$/, { fetch })) {
    for (const mes of await hijos(anio, /^\d{2}\/$/, { fetch })) {
      for (const dia of await hijos(mes, /^\d{2}\/$/, { fetch })) {
        const url = `${dia}chat.ttl`
        dias.push(url)
        if (dias.length >= n && (!hasta || url <= hasta || dias.length >= MAX_DIAS)) return { dias, hayMas: true }
      }
    }
  }
  return { dias, hayMas: false }
}
