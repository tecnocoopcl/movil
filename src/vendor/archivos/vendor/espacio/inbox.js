import { enLosPods } from '../../../solid-core/cooperativa.js'
import {
  deleteFile,
  getContainedResourceUrlAll,
  getDatetime,
  getSolidDataset,
  getStringNoLocale,
  getThing,
  getThingAll,
  getUrl,
  getUrlAll,
  setUrl,
} from '@inrupt/solid-client'
import { displayName, looksLikeContainer } from './paths.js'
import { ArchivosError, ensureContainer } from '../../pod/errores.js'
import { editProfile } from './pods.js'

/**
 * "Compartidos conmigo" (ver ADR-014).
 *
 * Solid no tiene un índice de lo que otros comparten con uno. Lo estándar es
 * el buzón (`ldp:inbox`, Linked Data Notifications): quien comparte deja una
 * notificación `as:Offer` en el buzón de quien recibe, y éste la lee desde su
 * propio pod. Los perfiles de la cooperativa no traían buzón; espacio lo crea
 * la primera vez que el socio abre Archivos.
 *
 * Como `operations.js`, todo recibe su E/S inyectada.
 */

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
const LDP_INBOX = 'http://www.w3.org/ns/ldp#inbox'
const LDP_CONTAINER = 'http://www.w3.org/ns/ldp#Container'
const AS = 'https://www.w3.org/ns/activitystreams#'
/** La app de espacio con que se trabaja lo compartido (p. ej. `encuestador`); sin ella, es de Archivos. */
export const ESPACIO_APP = 'https://tecnocooperativa.cl/ns/espacio#app'

const ttlString = (value) => JSON.stringify(String(value))

/** URL del ACL de un recurso, por su cabecera `Link: <…>; rel="acl"`. */
async function aclUrlOf(url, { fetch }) {
  const res = await fetch(url, { method: 'HEAD' })
  const link = res.headers.get('link') ?? ''
  const match = /<([^>]+)>\s*;\s*rel="?acl"?/i.exec(link)
  if (!match) throw new ArchivosError('EspacioInbox', 'El servidor no anuncia dónde está el ACL del buzón.')
  return new URL(match[1], url).href
}

/**
 * ACL del buzón: el socio lo gestiona; cualquier usuario con sesión del
 * servidor puede dejar una notificación (Append), pero no leer ni borrar las
 * que hay. Las notificaciones heredan solo la regla del dueño (`acl:default`).
 */
export function inboxAcl(inboxUrl, webId) {
  return `@prefix acl: <http://www.w3.org/ns/auth/acl#>.

<#dueno> a acl:Authorization;
  acl:agent <${webId}>;
  acl:accessTo <${inboxUrl}>;
  acl:default <${inboxUrl}>;
  acl:mode acl:Read, acl:Write, acl:Append, acl:Control.

<#socios> a acl:Authorization;
  acl:agentClass acl:AuthenticatedAgent;
  acl:accessTo <${inboxUrl}>;
  acl:mode acl:Append.
`
}

/**
 * Asegura que el socio tenga buzón: el contenedor `inbox/` de su pod
 * principal, con su ACL, declarado en el perfil como `ldp:inbox`.
 *
 * Si el perfil ya declara uno, se usa ése. Los perfiles de
 * `id.tecnocooperativa.cl` no se pueden editar desde espacio y traen el buzón
 * declarado de antemano: si es del pod del socio y todavía no existe, se crea.
 *
 * El perfil se lee con `publicFetch` (sin sesión): es público, y en
 * `id.tecnocooperativa.cl` queda fuera de los pods, donde el broker no deja
 * entrar al `fetch` de Archivos.
 *
 * @returns {Promise<string>} la URL del buzón
 */
export async function ensureInbox(webId, { fetch, publicFetch = fetch, primaryUrl }) {
  const profile = await getSolidDataset(webId.split('#')[0], { fetch: publicFetch })
  const me = getThing(profile, webId)
  const declared = me ? getUrl(me, LDP_INBOX) : null
  if (declared) {
    if (!declared.startsWith(primaryUrl)) return declared
    const res = await fetch(declared, { method: 'HEAD' })
    if (res.status !== 404) return declared
  }

  // Un perfil fuera del servidor de pods (id.tecnocooperativa.cl) se edita en
  // su repo, no desde espacio: sin buzón declarado, se dice y no se crea nada.
  if (!declared && !enLosPods(webId)) {
    throw new ArchivosError('EspacioInbox', `Tu perfil (${webId.split('#')[0]}) no declara ldp:inbox: hay que agregarlo donde se publica.`)
  }
  const inboxUrl = declared ?? new URL('inbox/', primaryUrl).href
  await ensureContainer(inboxUrl, { fetch })
  const aclUrl = await aclUrlOf(inboxUrl, { fetch })
  const res = await fetch(aclUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/turtle' },
    body: inboxAcl(inboxUrl, webId),
  })
  if (!res.ok) throw new ArchivosError('EspacioInbox', `No se pudo preparar tu buzón (${res.status}).`)

  if (!declared) await editProfile(webId, { fetch }, (thing) => setUrl(thing, LDP_INBOX, inboxUrl))
  return inboxUrl
}

/**
 * El buzón de otra persona, según su perfil público. `null` si no tiene —o
 * declara uno fuera del servidor de pods, que no se acepta: la notificación se
 * manda con la sesión del socio y no debe salir de la cooperativa.
 *
 * `fetch` es el global, sin sesión: el perfil ajeno es público.
 */
export async function findInbox(webId, { fetch }) {
  const profile = await getSolidDataset(webId.split('#')[0], { fetch })
  const person = getThing(profile, webId)
  const inbox = person ? getUrl(person, LDP_INBOX) : null
  if (!inbox) return null
  return enLosPods(inbox) ? inbox : null
}

/**
 * Notificación `as:Offer`: `actor` le comparte `entry` a `target`. Con
 * `entry.app`, lo compartido es una obra de esa app para editar en conjunto
 * (ver ADR-045) y la app la lista entre sus «compartidas conmigo».
 */
export function offerTurtle({ actor, target, entry, published = new Date() }) {
  const type = entry.isContainer ? `<${LDP_CONTAINER}>` : `<${AS}Document>`
  const app = entry.app ? `;\n  <${ESPACIO_APP}> ${ttlString(entry.app)}` : ''
  return `@prefix as: <${AS}>.
@prefix xsd: <http://www.w3.org/2001/XMLSchema#>.

<> a as:Offer;
  as:actor <${actor}>;
  as:target <${target}>;
  as:object <${entry.url}>;
  as:published ${ttlString(published.toISOString())}^^xsd:dateTime${app}.

<${entry.url}> a ${type};
  as:name ${ttlString(entry.name)}.
`
}

/**
 * Avisa a `target` que se le compartió `entry`. Devuelve `false` si esa
 * persona todavía no tiene buzón (no ha abierto una versión de espacio que lo
 * cree): quien comparte lo reintenta más tarde (ver `shared.js`).
 *
 * @param {object} deps
 * @param {typeof fetch} deps.publicFetch - para leer el perfil ajeno
 * @param {(inboxUrl: string, turtle: string) => Promise<Response>} deps.post - POST con la sesión
 */
export async function notifyShare({ actor, target, entry }, { publicFetch, post }) {
  const inbox = await findInbox(target, { fetch: publicFetch })
  if (!inbox) return false
  const res = await post(inbox, offerTurtle({ actor, target, entry }))
  if (!res.ok) throw new ArchivosError('EspacioNotify', `No se pudo avisar (${res.status}).`)
  return true
}

/**
 * ¿Puede espacio pedir `object` con la sesión del socio? Solo dentro del
 * servidor de la cooperativa: una notificación la puede dejar cualquiera, y
 * una URL a otro servidor se llevaría el token del socio.
 */
function acceptable(object) {
  return enLosPods(object)
}

/** Lee una notificación. `null` si no es un `as:Offer` válido. */
export function parseOffer(dataset, notificationUrl) {
  const offer = getThingAll(dataset).find((thing) => getUrlAll(thing, RDF_TYPE).includes(`${AS}Offer`))
  if (!offer) return null
  const object = getUrl(offer, `${AS}object`)
  const actor = getUrl(offer, `${AS}actor`)
  if (!object || !actor || !acceptable(object)) return null
  const described = getThing(dataset, object)
  const types = described ? getUrlAll(described, RDF_TYPE) : []
  return {
    notification: notificationUrl,
    url: object,
    name: (described && getStringNoLocale(described, `${AS}name`)) || displayName(object),
    isContainer: types.includes(LDP_CONTAINER) || looksLikeContainer(object),
    from: actor,
    sharedAt: getDatetime(offer, `${AS}published`)?.toISOString(),
    app: getStringNoLocale(offer, ESPACIO_APP) ?? null,
  }
}

/**
 * Lo compartido con el socio, leído de su buzón: lo más reciente primero, una
 * vez por recurso aunque se haya avisado varias veces. Lo que no se puede
 * leer o no es un `as:Offer` se ignora.
 */
export async function listSharedWithMe(inboxUrl, { fetch }) {
  const inbox = await getSolidDataset(inboxUrl, { fetch })
  const urls = getContainedResourceUrlAll(inbox)
  const offers = await Promise.all(
    urls.map(async (url) => {
      try {
        return parseOffer(await getSolidDataset(url, { fetch }), url)
      } catch {
        return null
      }
    }),
  )
  const byUrl = new Map()
  for (const offer of offers) {
    if (!offer) continue
    const { notification, ...item } = offer
    const known = byUrl.get(item.url)
    const notifications = [...(known?.notifications ?? []), notification]
    // De varios avisos por lo mismo manda el más reciente (nombre y fecha).
    const newest = !known || (item.sharedAt ?? '') > (known.sharedAt ?? '') ? item : known
    byUrl.set(item.url, { ...newest, notifications })
  }
  return [...byUrl.values()].sort((a, b) => (b.sharedAt ?? '').localeCompare(a.sharedAt ?? ''))
}

/** Quita algo de "Compartidos conmigo": borra sus notificaciones del buzón. */
export async function dismissShared(notifications, { fetch }) {
  for (const url of notifications) await deleteFile(url, { fetch })
}
