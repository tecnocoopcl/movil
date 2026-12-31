/**
 * Modelo puro de Contactos (ADR-051): sin E/S, probado en Node.
 *
 * Un contacto junta las direcciones de una persona: sus WebIDs y sus nodos
 * LoRa. También puede ser uno mismo (`propio`), para tener a mano los WebIDs
 * de cada cuenta.
 */
import { socioDeWebId, webIdDeSocio } from '../../solid-core/cooperativa.js'

export class ContactosError extends Error {
  name = 'ContactosError'
}

const MAX_NOMBRE = 120
const MAX_NOTA = 2000

/** «bea» → su WebID en la cooperativa; una URL http(s) se acepta de cualquier servidor. `null` si no es ninguna. */
export function normalizarWebId(texto) {
  const t = String(texto ?? '').trim()
  if (!t) return null
  if (/^https?:\/\//i.test(t)) {
    try {
      return new URL(t).href
    } catch {
      return null
    }
  }
  return webIdDeSocio(t)
}

/** `!980F13D4` o `980f13d4` → `!980f13d4`, como lo escribe Meshtastic. `null` si no es un nodo. */
export function normalizarNodo(texto) {
  const m = /^!?([0-9a-f]{8})$/i.exec(String(texto ?? '').trim())
  return m ? `!${m[1].toLowerCase()}` : null
}

function normalizarLista(valores, normalizar, error) {
  const lista = Array.isArray(valores) ? valores : []
  const vistos = new Set()
  for (const valor of lista) {
    if (!String(valor ?? '').trim()) continue
    const limpio = normalizar(valor)
    if (!limpio) throw new ContactosError(error(String(valor).trim()))
    vistos.add(limpio)
  }
  return [...vistos]
}

/** Valida y ordena lo que llega del formulario. Lanza `ContactosError` con un mensaje para la persona. */
export function prepararContacto(datos) {
  const nombre = String(datos?.nombre ?? '').trim().slice(0, MAX_NOMBRE)
  if (!nombre) throw new ContactosError('Escribe un nombre.')
  return {
    nombre,
    propio: datos?.propio === true,
    webIds: normalizarLista(datos?.webIds, normalizarWebId, (v) => `«${v}» no es un WebID ni un nombre de usuario.`),
    lora: normalizarLista(datos?.lora, normalizarNodo, (v) => `«${v}» no es un nodo LoRa: son 8 caracteres, como !980f13d4.`),
    nota: String(datos?.nota ?? '').trim().slice(0, MAX_NOTA),
  }
}

const plano = (texto) => String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Los propios primero; después, por nombre. */
export function ordenarContactos(contactos) {
  return [...contactos].sort((a, b) => Number(b.propio) - Number(a.propio) || a.nombre.localeCompare(b.nombre, 'es'))
}

/** Sin tildes ni mayúsculas, en el nombre y en las direcciones. */
export function buscarContactos(contactos, texto) {
  const t = plano(texto).trim()
  if (!t) return contactos
  return contactos.filter((c) => [c.nombre, ...c.webIds, ...c.lora].some((v) => plano(v).includes(t)))
}

export function contactoDeNodo(contactos, nodo) {
  return contactos.find((c) => c.lora.includes(nodo)) ?? null
}

/**
 * Lo que se le puede ofrecer a un campo «para» de Mensajes o de compartir: un
 * renglón por WebID de socio, porque ahí solo se aceptan socios. `valor` es lo
 * que se escribe en el campo.
 */
export function sugerencias(contactos, texto) {
  const partes = String(texto ?? '').split(/[\s,;]+/)
  const actual = partes.pop() ?? ''
  const puestos = new Set(partes.map((p) => normalizarWebId(p)).filter(Boolean))
  const t = plano(actual)
  return ordenarContactos(contactos)
    .flatMap((c) => c.webIds.map((webId) => ({ nombre: c.nombre, webId, valor: socioDeWebId(webId) })))
    .filter((s) => s.valor && !puestos.has(s.webId))
    // El WebID del servidor de pods no se puede abreviar: `bea` siempre es la identidad.
    .map((s) => (webIdDeSocio(s.valor) === s.webId ? s : { ...s, valor: s.webId }))
    .filter((s) => !t || plano(s.nombre).includes(t) || plano(s.valor).includes(t))
}

/** Reemplaza lo que se está escribiendo (el último trozo) por la sugerencia elegida. */
export function completar(texto, valor) {
  return `${String(texto ?? '').replace(/[^\s,;]*$/, '')}${valor}, `
}
