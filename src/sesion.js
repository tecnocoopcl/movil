import { refresh, getTokens } from '@inrupt/oidc-client-ext'
import { createDpopHeader } from '@inrupt/solid-client-authn-core'
import { borrarLlave, guardarLlave, leerLlave } from './llave.js'
import { COOPERATIVA } from './vendor/solid-core/cooperativa.js'

/**
 * La sesión del socio en el celular.
 *
 * A diferencia del escritorio (ADR-002), aquí espacio es un cliente web
 * normal: registro dinámico con `application_type: web` y un redirect `https`
 * a esta misma página, que es justo lo que CSS acepta sin vueltas.
 *
 * El token de acceso dura una hora y vive en memoria. Lo que se guarda en el
 * teléfono es la llave de renovación (`llave.js`): con ella se piden tokens
 * nuevos con una llamada normal, al abrir la app o cuando vence el que hay.
 * La clase `Session` de Inrupt no guarda esa llave, y por eso cerraba la
 * sesión a la hora; de Inrupt se usan solo las piezas de OIDC y DPoP.
 *
 * Una cuenta a la vez, la de la cooperativa: elegir otro proveedor o tener
 * varias cuentas, como en escritorio, queda para después.
 */

const NOMBRE = 'espacio móvil'
/** El login a medias, mientras el socio está en la página del proveedor. */
const CLAVE_LOGIN = 'movil:login'
/** Se renueva un minuto antes, para no mandar un token que vence en el camino. */
const MARGEN = 60 * 1000

/** Lo guardado: `{ proveedor, cliente, webId, llave?, dpop? }`. */
let guardado = null
/** El token en uso: `{ valor, dpop, vence }`. */
let token = null
let renovando = null

export const sesion = {
  get info() {
    return { isLoggedIn: guardado !== null, webId: guardado?.webId }
  },
  /** fetch con el token del socio, renovado si hace falta. */
  async fetch(url, init) {
    const { valor, dpop } = await tokenVigente()
    const headers = new Headers(init?.headers)
    headers.set('authorization', `DPoP ${valor}`)
    headers.set('dpop', await createDpopHeader(String(url), init?.method ?? 'GET', dpop))
    return fetch(url, { ...init, headers })
  },
  /**
   * Lo mismo para la API de la cooperativa, que exige que la prueba DPoP diga
   * también para qué token es (`ath`, RFC 9449). La de Inrupt no lo trae.
   */
  async fetchApi(url, init) {
    const { valor, dpop } = await tokenVigente()
    const headers = new Headers(init?.headers)
    headers.set('authorization', `DPoP ${valor}`)
    headers.set('dpop', await pruebaConToken(url, init?.method ?? 'GET', dpop, valor))
    return fetch(url, { ...init, headers })
  },
}

async function pruebaConToken(destino, metodo, dpop, valor) {
  const { origin, pathname } = new URL(destino)
  const { kty, crv, x, y } = dpop.publicKey
  const utf8 = (texto) => new TextEncoder().encode(texto)
  const parte = (objeto) => base64url(utf8(JSON.stringify(objeto)))
  const firmado = `${parte({ typ: 'dpop+jwt', alg: 'ES256', jwk: { kty, crv, x, y } })}.${parte({
    htm: metodo.toUpperCase(),
    htu: `${origin}${pathname}`,
    iat: Math.floor(Date.now() / 1000),
    jti: crypto.randomUUID(),
    ath: base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(valor)))),
  })}`
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, dpop.privateKey, utf8(firmado))
  return `${firmado}.${base64url(new Uint8Array(firma))}`
}

const vigente = () => token !== null && Date.now() < token.vence

function usar(tokens) {
  const dura = (tokens.expiresIn ?? 3600) * 1000
  token = { valor: tokens.accessToken, dpop: tokens.dpopKey, vence: Date.now() + dura - Math.min(MARGEN, dura / 2) }
  return token
}

async function tokenVigente() {
  if (vigente()) return token
  // Varios pedidos a la vez comparten la misma renovación.
  renovando ??= renovar().finally(() => (renovando = null))
  return renovando
}

/**
 * Pide un token nuevo con la llave. El proveedor a veces la cambia por otra y
 * anula la anterior: por eso va con candado (otra pestaña podría usar la vieja)
 * y se lee de nuevo lo guardado antes de usarla.
 */
function renovar() {
  return navigator.locks.request('movil:llave', async () => {
    const actual = await leerLlave()
    if (!actual?.llave) throw new Error('Tu sesión venció. Cierra la app y ábrela de nuevo.')
    try {
      const tokens = await refresh(actual.llave, actual.proveedor, actual.cliente, actual.dpop)
      if (tokens.refreshToken && tokens.refreshToken !== actual.llave) {
        await guardarLlave({ ...actual, llave: tokens.refreshToken })
      }
      return usar(tokens)
    } catch (err) {
      // El proveedor ya no la acepta. Un corte de red no la borra.
      if (err?.error === 'invalid_grant') await guardarLlave({ ...actual, llave: undefined })
      throw err
    }
  })
}

/** A dónde vuelve el login: la raíz de la app, sin query ni hash. */
const redirectUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).href

async function json(respuesta) {
  if (!respuesta.ok) throw new Error(`El proveedor de login respondió ${respuesta.status}.`)
  return respuesta.json()
}

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const alAzar = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

/** Va a la página del proveedor. Con `prompt: 'none'`, vuelve sin preguntar nada. */
async function irAlProveedor({ proveedor, cliente, prompt }) {
  const verificador = alAzar()
  const state = alAzar()
  const reto = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)))
  localStorage.setItem(CLAVE_LOGIN, JSON.stringify({ proveedor, cliente, verificador, state }))
  const url = new URL(proveedor.authorizationEndpoint)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: cliente.clientId,
    redirect_uri: redirectUrl(),
    scope: 'openid offline_access webid',
    code_challenge: base64url(reto),
    code_challenge_method: 'S256',
    state,
    prompt,
  })
  window.location.assign(url)
  // La página se va: nada de lo que sigue tiene que correr.
  return new Promise(() => {})
}

export async function entrar() {
  const conf = await json(await fetch(new URL('.well-known/openid-configuration', COOPERATIVA.issuer)))
  const proveedor = {
    issuer: conf.issuer,
    authorizationEndpoint: conf.authorization_endpoint,
    tokenEndpoint: conf.token_endpoint,
    revocationEndpoint: conf.revocation_endpoint,
    jwksUri: conf.jwks_uri,
    grantTypesSupported: conf.grant_types_supported,
  }
  const registro = await json(
    await fetch(conf.registration_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: NOMBRE,
        application_type: 'web',
        redirect_uris: [redirectUrl()],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: 'openid offline_access webid',
      }),
    }),
  )
  const cliente = { clientId: registro.client_id, clientSecret: registro.client_secret }
  // `consent` es lo que hace que el proveedor entregue la llave de renovación.
  return irAlProveedor({ proveedor, cliente, prompt: 'consent' })
}

/** Termina el login que viene de vuelta. `null` si el proveedor no lo aceptó. */
async function terminarLogin(params) {
  const login = JSON.parse(localStorage.getItem(CLAVE_LOGIN) ?? 'null')
  localStorage.removeItem(CLAVE_LOGIN)
  // Limpia `code` y `state` de la barra: si no, recargar intentaría usarlos de nuevo.
  window.history.replaceState(null, '', redirectUrl())
  if (!login || login.state !== params.get('state')) return null
  if (params.has('iss') && params.get('iss') !== login.proveedor.issuer) throw new Error('El login volvió de otro proveedor.')
  if (!params.has('code')) {
    await borrarLlave()
    return null
  }
  const tokens = await getTokens(
    login.proveedor,
    login.cliente,
    {
      grantType: 'authorization_code',
      code: params.get('code'),
      codeVerifier: login.verificador,
      redirectUrl: redirectUrl(),
    },
    true,
  )
  guardado = {
    proveedor: login.proveedor,
    cliente: login.cliente,
    webId: tokens.webId,
    llave: tokens.refreshToken,
    dpop: tokens.dpopKey,
  }
  await guardarLlave(guardado)
  usar(tokens)
  return guardado.webId
}

/**
 * Sin llave que sirva, el proveedor igual puede recordar al socio: se pasa por
 * él sin preguntar nada. Si no lo recuerda, vuelve con un error y hay que entrar.
 */
async function recuperarEnElProveedor({ proveedor, cliente }) {
  // Primero, que responda: sin conexión se quedaría en una página en blanco.
  await fetch(new URL('.well-known/openid-configuration', proveedor.issuer), { cache: 'no-store' })
  return irAlProveedor({ proveedor, cliente, prompt: 'none' })
}

async function alAbrir() {
  const params = new URLSearchParams(window.location.search)
  if (params.has('state') && (params.has('code') || params.has('error'))) {
    const webId = await terminarLogin(params)
    if (webId) return webId
  }
  const previo = await leerLlave()
  if (!previo) return null
  guardado = previo
  try {
    try {
      await tokenVigente()
    } catch (err) {
      if ((await leerLlave())?.llave) throw err
      await recuperarEnElProveedor(previo)
    }
  } catch (err) {
    guardado = null
    throw Object.assign(new Error(err?.message ?? String(err)), { sesionGuardada: true })
  }
  return previo.webId
}

let apertura = null

/**
 * Al abrir la app: termina un login que viene de vuelta, o recupera la sesión
 * guardada. Devuelve el WebID, o `null` si hay que entrar. Si falla con
 * `sesionGuardada`, no hubo conexión: basta con reintentar.
 */
export function restaurar() {
  // Una sola vez por carga: el `code` del login no se puede usar dos veces.
  apertura ??= alAbrir()
  return apertura
}

// Al volver a la app después de un rato, sin token ni llave con que renovarlo.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !guardado || vigente()) return
  const previo = await leerLlave()
  if (previo && !previo.llave) recuperarEnElProveedor(previo).catch(() => {})
})

export async function salir() {
  const previo = await leerLlave()
  guardado = null
  token = null
  await borrarLlave()
  if (!previo?.llave) return
  const { clientId, clientSecret } = previo.cliente
  // Anula la llave también en el proveedor; si no hay red, vence sola.
  await fetch(previo.proveedor.revocationEndpoint, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}` },
    body: new URLSearchParams({ token: previo.llave, token_type_hint: 'refresh_token' }),
  }).catch(() => {})
}
