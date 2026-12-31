/**
 * Linked Data Notifications genérico (ver ADR-019 y ADR-029).
 *
 * Sin dependencias: la E/S llega inyectada. Aquí vive lo que comparten
 * Archivos, Mensajes y los avisos de apps; el Turtle de los `as:Offer`
 * heredados lo sigue leyendo Archivos.
 */

export const AS_CONTEXT = 'https://www.w3.org/ns/activitystreams'
/** Tope al leer una notificación: cualquier cuenta puede escribir en un buzón. */
export const MAX_NOTIFICATION_BYTES = 64 * 1024

const asType = (value) => (Array.isArray(value) ? value[0] : value)
const asId = (value) => (value && typeof value === 'object' ? value.id ?? value['@id'] : value)
const asTime = (value) => {
  const t = Date.parse(value)
  return Number.isNaN(t) ? undefined : new Date(t).toISOString()
}

/** Arma una actividad de Activity Streams lista para el buzón. */
export function buildActivity({ type, actor, object, target, context, generator, name, summary, url, published = new Date() }) {
  const activity = { '@context': AS_CONTEXT, type, actor, published: published.toISOString() }
  if (object !== undefined) activity.object = object
  if (target) activity.target = target
  if (context) activity.context = context
  if (generator) activity.generator = generator
  if (name) activity.name = name
  if (summary) activity.summary = summary
  if (url) activity.url = url
  return activity
}

/**
 * Deja `activity` en `inboxUrl`.
 * @param {(inboxUrl: string, body: string, contentType: string) => Promise<Response>} post
 */
export async function postActivity(inboxUrl, activity, { post }) {
  const res = await post(inboxUrl, JSON.stringify(activity), 'application/ld+json')
  if (!res.ok) throw new Error(`No se pudo avisar (${res.status}).`)
  return true
}

/**
 * Lee una notificación JSON-LD. `null` si no es JSON, es demasiado grande o no
 * trae tipo y actor. Los campos pueden venir como cadena o como `{id}`.
 */
export function parseActivity(text, url) {
  if (typeof text !== 'string' || text.length > MAX_NOTIFICATION_BYTES) return null
  let json
  try {
    json = JSON.parse(text)
  } catch {
    return null
  }
  if (!json || typeof json !== 'object') return null
  const type = asType(json.type ?? json['@type'])
  const actor = asId(json.actor)
  if (typeof type !== 'string' || typeof actor !== 'string') return null
  const generator = asId(json.generator)
  return {
    notification: url,
    type: type.replace(/^as:|^https:\/\/www\.w3\.org\/ns\/activitystreams#/, ''),
    actor,
    object: asId(json.object),
    target: asId(json.target),
    context: asId(json.context),
    generator: typeof generator === 'string' ? generator : undefined,
    name: typeof json.name === 'string' ? json.name : undefined,
    summary: typeof json.summary === 'string' ? json.summary : undefined,
    url: typeof json.url === 'string' ? json.url : undefined,
    published: asTime(json.published),
  }
}

/**
 * ¿Prueba `objectUrl` que `actorWebId` es quien lo dice? Solo el dueño de un
 * pod escribe en él, así que el objeto tiene que estar bajo el `pim:storage`
 * del actor. `storagesOf(webId)` devuelve esas raíces (con barra final).
 */
export async function verifyOwnership(objectUrl, actorWebId, { storagesOf }) {
  let object
  try {
    object = new URL(objectUrl)
  } catch {
    return false
  }
  if (object.protocol !== 'https:') return false
  let storages
  try {
    storages = await storagesOf(actorWebId)
  } catch {
    return false
  }
  return storages.some((root) => {
    const base = new URL(root)
    return base.origin === object.origin && object.pathname.startsWith(base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`)
  })
}
