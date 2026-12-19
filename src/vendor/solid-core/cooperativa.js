/**
 * Dónde está la cooperativa (ADR-012 de medio): las identidades en
 * `id.tecnocooperativa.cl/<socio>#me` y los pods en
 * `pods.tecnocooperativa.cl/<socio>/`, que también es el proveedor de login.
 *
 * Un socio se reconoce por su WebID: el de la cooperativa o el que el
 * servidor de pods crea con cada cuenta (`pods…/<socio>/profile/card#me`).
 * Por ahora la mensajería, los avisos y compartir son solo entre socios.
 */
export const COOPERATIVA = Object.freeze({
  /** Proveedor de login por defecto. */
  issuer: 'https://pods.tecnocooperativa.cl/',
  /** Servidor de pods: la sesión del socio solo se manda ahí. */
  pods: 'https://pods.tecnocooperativa.cl/',
  /** Servidor de identidades. */
  identidades: 'https://id.tecnocooperativa.cl/',
})

const NOMBRE = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u

/** `bea` → `https://id.tecnocooperativa.cl/bea#me`; `null` si no es un nombre válido. */
export function webIdDeSocio(nombre) {
  const n = String(nombre ?? '').trim().toLowerCase()
  return NOMBRE.test(n) ? `${COOPERATIVA.identidades}${encodeURIComponent(n)}#me` : null
}

/** El nombre del socio dueño de este WebID, o `null` si no es de un socio. */
export function socioDeWebId(webId) {
  let url
  try {
    url = new URL(webId)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.hash !== '#me' || url.search) return null
  const partes = url.pathname.split('/').slice(1)
  let nombre = null
  if (url.origin === new URL(COOPERATIVA.identidades).origin && partes.length === 1) nombre = partes[0]
  else if (url.origin === new URL(COOPERATIVA.pods).origin && partes.length === 3 && partes[1] === 'profile' && partes[2] === 'card') {
    nombre = partes[0]
  }
  if (!nombre) return null
  try {
    nombre = decodeURIComponent(nombre)
  } catch {
    return null
  }
  return NOMBRE.test(nombre) ? nombre : null
}

export function esSocio(webId) {
  return socioDeWebId(webId) !== null
}

/** El pod que corresponde a un socio por su WebID (sin leer el perfil). */
export function podDeSocio(webId) {
  const nombre = socioDeWebId(webId)
  return nombre ? `${COOPERATIVA.pods}${encodeURIComponent(nombre)}/` : null
}

/** ¿Está `url` en el servidor de pods? Solo ahí se manda la sesión del socio. */
export function enLosPods(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && u.origin === new URL(COOPERATIVA.pods).origin
  } catch {
    return false
  }
}

/** Para mostrar: el nombre del socio, o el WebID entero si no es de la cooperativa. */
export function nombreCorto(webId) {
  return socioDeWebId(webId) ?? String(webId ?? '')
}
