import { EVENTS, Session } from '@inrupt/solid-client-authn-browser'
import { COOPERATIVA } from './vendor/solid-core/cooperativa.js'

/**
 * La sesión del socio en el celular.
 *
 * A diferencia del escritorio (ADR-002), aquí espacio es un cliente web
 * normal: la librería hace el registro dinámico con `application_type: web`
 * y un redirect `https` a esta misma página, que es justo lo que CSS acepta
 * sin vueltas. PKCE y DPoP los pone la librería.
 *
 * Una cuenta a la vez, la de la cooperativa: elegir otro proveedor o tener
 * varias cuentas, como en escritorio, queda para después.
 */
export const sesion = new Session({ clientName: 'espacio móvil' })

/** A dónde vuelve el login: la raíz de la app, sin query ni hash. */
const redirectUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).href

/**
 * Al abrir la app: termina un login que viene de vuelta, o recupera la
 * sesión anterior. Devuelve el WebID, o `null` si hay que entrar.
 */
export async function restaurar() {
  const info = await sesion.handleIncomingRedirect({ url: window.location.href, restorePreviousSession: true })
  // Limpia `code` y `state` de la barra: si no, recargar intentaría usarlos de nuevo.
  if (window.location.search) window.history.replaceState(null, '', redirectUrl())
  return info?.isLoggedIn && info.webId ? info.webId : null
}

export function entrar() {
  return sesion.login({ oidcIssuer: COOPERATIVA.issuer, redirectUrl: redirectUrl(), clientName: 'espacio móvil' })
}

export async function salir() {
  await sesion.logout({ logoutType: 'app' })
}

/** El servidor cerró la sesión (token vencido sin renovar, por ejemplo). */
export function alCerrarse(fn) {
  sesion.events.on(EVENTS.LOGOUT, fn)
  sesion.events.on(EVENTS.SESSION_EXPIRED, fn)
  return () => {
    sesion.events.off(EVENTS.LOGOUT, fn)
    sesion.events.off(EVENTS.SESSION_EXPIRED, fn)
  }
}
