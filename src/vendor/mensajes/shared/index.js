/**
 * Modelo puro de Mensajes (ADR-029): sin E/S, probado en Node.
 *
 * Un chat es un `meeting:LongChat` de Solid Chat: `index.ttl` con los
 * participantes y, por día (UTC), `AAAA/MM/DD/chat.ttl` con los mensajes.
 */

import { esSocio, nombreCorto, socioDeWebId, webIdDeSocio } from '../../solid-core/cooperativa.js'

export const MENSAJE_BORRADO = '(mensaje borrado)'
export const MAX_MENSAJE = 4000

const dos = (n) => String(n).padStart(2, '0')

/** Ruta relativa del archivo de un día (UTC): `2026/11/08/chat.ttl`. */
export function rutaDia(fecha) {
  const d = new Date(fecha)
  return `${d.getUTCFullYear()}/${dos(d.getUTCMonth() + 1)}/${dos(d.getUTCDate())}/chat.ttl`
}

/** Id de mensaje en su archivo: `Msg` + milisegundos + sufijo (como SolidOS). */
export function idMensaje(fecha, azar = Math.random) {
  return `Msg${new Date(fecha).getTime()}${Math.floor(azar() * 1e4).toString().padStart(4, '0')}`
}

/** Quita lo que no es texto (controles salvo salto y tab) y recorta. `''` si queda vacío. */
export function limpiarTexto(texto) {
  return String(texto ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, MAX_MENSAJE)
}

/**
 * «bea» → su WebID en la cooperativa; un WebID https se acepta si es de un
 * socio: por ahora la mensajería es entre socios de la cooperativa. `null` si
 * no es ninguna de las dos (ver ADR-009).
 */
export function resolverDestinatario(texto) {
  const t = String(texto ?? '').trim()
  if (!t) return null
  if (/^https:\/\//i.test(t)) return esSocio(t) ? new URL(t).href : null
  return webIdDeSocio(t)
}

/** «bea, https://id.tecnocooperativa.cl/carla#me» → WebIDs únicos, sin el propio. */
export function parsearDestinatarios(texto, yo) {
  const vistos = new Set()
  const invalidos = []
  const propio = socioDeWebId(yo)
  for (const parte of String(texto ?? '').split(/[,\n;]/)) {
    if (!parte.trim()) continue
    const webId = resolverDestinatario(parte)
    if (!webId) invalidos.push(parte.trim())
    else if (webId !== yo && (!propio || socioDeWebId(webId) !== propio)) vistos.add(webId)
  }
  return { webIds: [...vistos], invalidos }
}

export { nombreCorto }

/** Título a mostrar: el del grupo o los nombres de los demás. */
export function tituloDelChat(chat, yo) {
  if (chat.titulo) return chat.titulo
  const otros = chat.participantes.filter((p) => p !== yo).map(nombreCorto)
  return otros.length ? otros.join(', ') : 'Notas para mí'
}

/** Chat 1:1 existente con `otro` (sin título propio): se reutiliza en vez de crear otro. */
export function chatDirecto(chats, yo, otro) {
  return (
    chats.find(
      (c) =>
        !c.titulo &&
        c.participantes.length === 2 &&
        c.participantes.includes(yo) &&
        c.participantes.includes(otro),
    ) ?? null
  )
}

/**
 * Aplica ediciones y borrados append-only de Solid Chat: un mensaje
 * reemplazado (`reemplazadoPor`) se oculta y se muestra su reemplazo; uno
 * borrado queda como marca. Lo más antiguo primero.
 */
export function mensajesVisibles(mensajes) {
  const reemplazados = new Set(mensajes.filter((m) => m.reemplazadoPor).map((m) => m.id))
  return mensajes
    .filter((m) => !m.reaccionA && !reemplazados.has(m.id))
    .map((m) => (m.borrado ? { ...m, contenido: MENSAJE_BORRADO } : m))
    .sort((a, b) => a.creado.localeCompare(b.creado) || a.id.localeCompare(b.id))
}

/** ¿`url` es un mensaje de este chat? Va como IRI al pod: nada que pueda salirse de ella. */
export function esMensajeDe(raiz, url) {
  return typeof url === 'string' && url.startsWith(raiz) && /^\d{4}\/\d{2}\/\d{2}\/chat\.ttl#[^\s<>"{}|\\^`]+$/.test(url.slice(raiz.length))
}

/** ¿Es un solo emoji? Llega de otros y se muestra tal cual: nada de textos. */
export function esEmoji(texto) {
  return (
    typeof texto === 'string' &&
    /^(?:\p{RI}{2}|[0-9#*]\uFE0F?\u20E3|\p{ExtPict}(?:\uFE0F|\p{EMod})?[\u{E0020}-\u{E007F}]*(?:\u200D\p{ExtPict}(?:\uFE0F|\p{EMod})?)*)$/u.test(texto)
  )
}

/** El mensaje que se ve hoy en lugar del de `url`: cada edición reemplaza a la anterior. */
function buscadorVigente(todos) {
  const porUrl = new Map(todos.map((m) => [m.url, m]))
  const porId = new Map(todos.map((m) => [m.id, m]))
  return (url) => {
    let m = porUrl.get(url)
    // Los `vistos` cortan un ciclo.
    for (const vistos = new Set(); m?.reemplazadoPor && !vistos.has(m); ) {
      vistos.add(m)
      m = porId.get(m.reemplazadoPor) ?? m
    }
    return m
  }
}

/**
 * Agrega `reacciones` ([{ autor, emoji }]) a los mensajes: una por persona, la
 * última. `porEnviar` son las que aún no salen del equipo, en orden: llegarán
 * después que todas.
 */
export function conReacciones(mensajes, todos, porEnviar = []) {
  const vigente = buscadorVigente(todos)
  const enviadas = todos.filter((m) => m.reaccionA).sort((a, b) => a.creado.localeCompare(b.creado) || a.id.localeCompare(b.id))
  const porMensaje = new Map()
  for (const { reaccionA, autor, emoji } of [...enviadas, ...porEnviar]) {
    const url = vigente(reaccionA)?.url
    if (!url) continue
    if (!porMensaje.has(url)) porMensaje.set(url, new Map())
    const deEste = porMensaje.get(url)
    if (emoji) deEste.set(autor, emoji)
    else deEste.delete(autor)
  }
  return mensajes.map((m) => {
    const suyas = m.borrado ? null : porMensaje.get(m.url)
    return suyas?.size ? { ...m, reacciones: [...suyas].map(([autor, emoji]) => ({ autor, emoji })) } : m
  })
}

/**
 * Agrega `cita` a las respuestas: el mensaje citado como se ve hoy (editado o
 * borrado), o `null` si no está entre `todos`.
 */
export function conCitas(mensajes, todos) {
  const vigente = buscadorVigente(todos)
  const cita = (url) => {
    const m = vigente(url)
    return m ? { url: m.url, autor: m.autor, contenido: m.borrado ? MENSAJE_BORRADO : m.contenido } : null
  }
  return mensajes.map((m) => (m.respuestaA ? { ...m, cita: cita(m.respuestaA) } : m))
}

/** Día local de un mensaje, para separadores en la conversación. */
export function claveDiaLocal(iso) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
}

/** Mensajes en tandas por día local, en orden. */
export function agruparPorDia(mensajes) {
  const grupos = []
  for (const m of mensajes) {
    const dia = claveDiaLocal(m.creado)
    const ultimo = grupos[grupos.length - 1]
    if (ultimo?.dia === dia) ultimo.mensajes.push(m)
    else grupos.push({ dia, mensajes: [m] })
  }
  return grupos
}

/** Mensajes de otros posteriores a `ultimoLeido` (ISO). */
export function contarNoLeidos(mensajes, ultimoLeido, yo) {
  return mensajes.filter((m) => m.autor !== yo && (!ultimoLeido || m.creado > ultimoLeido)).length
}

/** ¿`url` es la raíz de un chat guardado? El renderer solo puede pedir chats conocidos. */
export function esRaizConocida(chats, url) {
  return typeof url === 'string' && chats.some((c) => c.raiz === url)
}

const mayor = (a, b) => ((a ?? '') > (b ?? '') ? a : b)
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function mezclarChat(base, local, remoto) {
  const ultimo = (local.ultimo?.creado ?? '') > (remoto.ultimo?.creado ?? '') ? local.ultimo : remoto.ultimo
  const ultimoLeido = mayor(local.ultimoLeido, remoto.ultimoLeido)
  const silenciado = igual(local.silenciado, base?.silenciado) ? remoto.silenciado : local.silenciado
  return sinVacios({
    ...local,
    ...remoto,
    participantes: [...new Set([...remoto.participantes, ...local.participantes])],
    ultimo,
    ultimoLeido,
    silenciado,
  })
}

/** Los no leídos se cuentan en cada equipo; `undefined` no existe en JSON. */
function sinVacios({ noLeidos: _noLeidos, ...chat }) {
  return Object.fromEntries(Object.entries(chat).filter(([, v]) => v !== undefined))
}

const chatsDe = (datos) =>
  (Array.isArray(datos?.chats) ? datos.chats : []).filter((c) => typeof c?.raiz === 'string' && Array.isArray(c.participantes))

/** `chats.json` de dos equipos: la suma de los chats, con lo último leído y lo último llegado de cada uno. */
export function mezclarChats(base, local, remoto) {
  const de = (datos) => new Map(chatsDe(datos).map((c) => [c.raiz, c]))
  const [b, l, r] = [de(base), de(local), de(remoto)]
  const chats = [...new Set([...r.keys(), ...l.keys()])].map((raiz) => {
    const [mio, suyo] = [l.get(raiz), r.get(raiz)]
    return mio && suyo ? mezclarChat(b.get(raiz), mio, suyo) : sinVacios(mio ?? suyo)
  })
  // Mismo orden en todos los equipos: si no, cada uno volvería a escribir el suyo.
  return { chats: chats.sort((x, y) => (x.creado ?? '').localeCompare(y.creado ?? '') || x.raiz.localeCompare(y.raiz)) }
}
