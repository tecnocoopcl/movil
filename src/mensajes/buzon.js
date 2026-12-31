import { getPodUrlAll } from '@inrupt/solid-client'
import { fetchArchivos } from '../host.js'
import { ensureInbox } from '../vendor/archivos/vendor/espacio/inbox.js'
import { contenidosDe } from '../vendor/mensajes/main/rdf.js'
import { enLosPods, esSocio, podDeSocio } from '../vendor/solid-core/cooperativa.js'
import { parseActivity, verifyOwnership } from '../vendor/solid-core/ldn.js'

/**
 * El buzón del socio, visto desde Mensajes: invitaciones a chats y avisos de
 * mensajes nuevos. Lo mismo que `services/buzon.ts` en espacio, salvo que aquí
 * no se borra un aviso al procesarlo, sino cuando su chat queda leído: el
 * escritorio todavía tiene que verlo para avisar, y así tampoco avisa de lo que
 * ya se leyó en el teléfono. Lo que no es de Mensajes no se toca.
 */

const A_LA_VEZ = 6
const fetchPublico = (url, init) => fetch(url, init)

/** Los pods que declara un socio. El perfil es público: se lee sin la sesión. */
async function podsDe(webId) {
  try {
    const declarados = (await getPodUrlAll(webId, { fetch: fetchPublico })).filter(enLosPods)
    if (declarados.length) return declarados.map((u) => (u.endsWith('/') ? u : `${u}/`))
  } catch {
    // Sin perfil legible, el pod que implica su WebID.
  }
  return [podDeSocio(webId)].filter(Boolean)
}

/**
 * @param {string} webId
 * @param {() => Promise<object>} getContexto `contextoMensajes` de esa cuenta
 * @param {object} mensajes el servicio de Mensajes
 */
export function crearBuzon(webId, getContexto, mensajes) {
  let direccion = null
  /** Ya mirados y sin nada que hacer con ellos aquí. */
  const vistos = new Set()
  /** Avisos de un chat al día en este teléfono: URL del aviso → raíz del chat. */
  const porLeer = new Map()

  async function preparar() {
    const ctx = await getContexto()
    // Crearlo puede tocar el perfil y el ACL del buzón, fuera de las carpetas de Mensajes.
    direccion ??= await ensureInbox(webId, { fetch: fetchArchivos, publicFetch: fetchPublico, primaryUrl: ctx.raiz })
    return ctx.fetchBuzon(direccion)
  }

  /** `{ url, tipo, chat, objeto }` si es de Mensajes; `null` si no, o si aún no se puede saber. */
  async function leer(url, fetch) {
    const res = await fetch(url, { headers: { accept: 'application/ld+json, text/turtle;q=0.8' } })
    if (!res.ok) return null
    const a = parseActivity(await res.text(), url)
    if (a && esSocio(a.actor) && typeof a.object === 'string') {
      // Una invitación vale solo si el chat está en el pod de quien invita.
      if (a.type === 'Invite' && (await verifyOwnership(a.object, a.actor, { storagesOf: podsDe }))) {
        return { url, tipo: 'Invite', chat: a.object.split('#')[0].replace(/index\.ttl$/, ''), objeto: a.object }
      }
      // El mensaje puede estar en el pod de otro participante (el que creó el
      // chat): se acepta si es de un chat de la lista y lo manda alguien de él.
      if (a.type === 'Create' && typeof a.context === 'string' && a.object.startsWith(a.context)) {
        return { url, tipo: 'Create', chat: a.context, actor: a.actor }
      }
    }
    vistos.add(url)
    return null
  }

  async function sondear() {
    const fetch = await preparar()
    const res = await fetch(direccion, { headers: { accept: 'text/turtle' } })
    if (!res.ok) throw new Error(`No se pudo leer tu buzón (${res.status}).`)
    const hay = contenidosDe(await res.text(), direccion)
    for (const url of porLeer.keys()) if (!hay.includes(url)) porLeer.delete(url)

    const nuevos = hay.filter((url) => !vistos.has(url) && !porLeer.has(url))
    const avisos = []
    for (let i = 0; i < nuevos.length; i += A_LA_VEZ) {
      const tanda = await Promise.all(nuevos.slice(i, i + A_LA_VEZ).map((url) => leer(url, fetch).catch(() => null)))
      avisos.push(...tanda.filter(Boolean))
    }

    for (const aviso of avisos.filter((a) => a.tipo === 'Invite')) {
      if (await mensajes.buzon.invitacion(aviso.objeto)) porLeer.set(aviso.url, aviso.chat)
    }
    const { chats } = await mensajes.chats()
    const deUnChat = new Map()
    for (const a of avisos) if (a.tipo === 'Create') deUnChat.set(a.chat, [...(deUnChat.get(a.chat) ?? []), a])
    for (const [raiz, suyos] of deUnChat) {
      const chat = chats.find((c) => c.raiz === raiz)
      const validos = suyos.filter((a) => chat?.participantes.includes(a.actor))
      // Varios mensajes del mismo chat se traen de una vez.
      if (validos.length && (await mensajes.buzon.mensaje(raiz))) for (const a of validos) porLeer.set(a.url, raiz)
    }
    await limpiar()
  }

  /** Borra los avisos de los chats que ya no tienen nada sin leer. */
  async function limpiar() {
    if (!porLeer.size) return
    const { chats } = await mensajes.chats()
    const leidos = new Set(chats.filter((c) => c.noLeidos === 0 && c.ultimoLeido).map((c) => c.raiz))
    const fetch = await preparar()
    await Promise.all(
      [...porLeer].map(async ([url, raiz]) => {
        if (!leidos.has(raiz)) return
        const res = await fetch(url, { method: 'DELETE' })
        if (!res.ok && res.status !== 404) return
        porLeer.delete(url)
        vistos.add(url)
      }),
    )
  }

  return { sondear, limpiar }
}
