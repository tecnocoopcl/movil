import { guardarJson, leerJson } from '../../solid-core/index.js'
import {
  CalendarioError,
  actualizarCalendario,
  borrarCalendario,
  borrarEvento,
  crearCalendario,
  esCalendarioDe,
  esEventoDe,
  guardarEvento,
  listarCalendarios,
  listarEventos,
} from './operations.js'

/**
 * Versión de `cache.json`. La 2 guarda el aviso de cada evento: una caché
 * escrita por una versión anterior no lo trae, y creerle lo borraría al
 * guardar el evento.
 */
const VERSION_CACHE = 2

/**
 * El calendario como servicio, sin saber quién lo llama.
 *
 * En escritorio lo envuelve `ipc.js` (proceso main de Electron); en el
 * celular lo llama directo la PWA (apps/movil). Cada método devuelve
 * `{ ok, value }` o `{ ok: false, error }`, la misma forma que ve la vista.
 *
 * No importa nada de `apps/*`: recibe la autorización ya resuelta vía
 * `getFetch()` y su raíz vía `getRootUrl()`.
 *
 * El broker ya impide salir de `Aplicaciones/calendario/`, pero dentro de ese
 * alcance la vista todavía podría pedir, por ejemplo, borrar la raíz entera
 * como si fuera un calendario. Por eso cada URL que llega se comprueba aquí
 * contra la forma que debe tener.
 *
 * @param {object} deps
 * @param {() => Promise<string>} deps.getRootUrl - contenedor raíz de los datos (`Aplicaciones/calendario/data/`)
 * @param {() => Promise<string>} deps.getAppUrl - configuración y caché (`Aplicaciones/calendario/`)
 * @param {() => typeof fetch} deps.getFetch - fetch autorizado por el broker
 */
export function crearServicioCalendario({ getRootUrl, getAppUrl, getFetch }) {
  /**
   * url → { modified, evento }. Se guarda en `Aplicaciones/calendario/cache.json`
   * para que al abrir el calendario en otro arranque —o en otro equipo— no
   * haya que volver a bajar evento por evento lo que no cambió. Se vacía al
   * cambiar de raíz (otra sesión).
   */
  let cache = new Map()
  let cacheRaiz = null
  let cacheCargada = false
  let cacheGuardada = ''

  async function raiz() {
    const url = await getRootUrl()
    if (url !== cacheRaiz) {
      cache = new Map()
      cacheRaiz = url
      cacheCargada = false
      cacheGuardada = ''
    }
    return url
  }

  const cacheUrl = async () => new URL('cache.json', await getAppUrl()).href
  const configUrl = async () => new URL('config.json', await getAppUrl()).href

  /** La caché guardada, solo con eventos de esta raíz: es un archivo del pod, no se le cree de más. */
  async function cargarCache(root, fetch) {
    if (cacheCargada) return
    cacheCargada = true
    try {
      const datos = await leerJson(await cacheUrl(), { fetch })
      if (datos?.version !== VERSION_CACHE) return
      for (const [url, entrada] of Object.entries(datos.eventos ?? {})) {
        if (esEventoDe(root, url) && typeof entrada?.modified === 'string' && entrada.evento) {
          cache.set(url, entrada)
        }
      }
      cacheGuardada = JSON.stringify(Object.fromEntries(cache))
    } catch {
      // Sin caché se baja todo, como antes.
    }
  }

  /** Deja en la caché solo lo que sigue existiendo, y la guarda si cambió. */
  async function guardarCache(vigentes, fetch) {
    for (const url of cache.keys()) if (!vigentes.has(url)) cache.delete(url)
    const eventos = Object.fromEntries(cache)
    const serie = JSON.stringify(eventos)
    if (serie === cacheGuardada) return
    try {
      await guardarJson(await cacheUrl(), { version: VERSION_CACHE, eventos }, { fetch })
      cacheGuardada = serie
    } catch {
      // Se reintenta en la próxima carga.
    }
  }

  async function handled(fn) {
    try {
      return { ok: true, value: await fn() }
    } catch (err) {
      const error = err instanceof CalendarioError ? err : null
      return {
        ok: false,
        error: {
          name: error?.name ?? 'CalendarioError',
          message: err instanceof Error ? err.message : String(err),
        },
      }
    }
  }

  async function calendarioValido(url) {
    if (!esCalendarioDe(await raiz(), url)) throw new CalendarioError('CalendarioInvalid', 'Calendario inválido.')
  }

  return {
    cargar: () =>
      handled(async () => {
        const root = await raiz()
        const fetch = getFetch()
        await cargarCache(root, fetch)
        const calendarios = await listarCalendarios(root, { fetch })
        const porCalendario = await Promise.all(calendarios.map((c) => listarEventos(c.url, { fetch, cache })))
        const vigentes = new Set(porCalendario.flatMap((r) => r.eventos.map((e) => e.url)))
        void guardarCache(vigentes, fetch)
        return {
          raiz: root,
          calendarios,
          eventos: porCalendario.flatMap((r) => r.eventos),
          ilegibles: porCalendario.flatMap((r) => r.ilegibles),
        }
      }),

    crearCalendario: (datos) => handled(async () => crearCalendario(await raiz(), datos, { fetch: getFetch() })),

    actualizarCalendario: (url, datos) =>
      handled(async () => {
        await calendarioValido(url)
        return actualizarCalendario(url, datos, { fetch: getFetch() })
      }),

    borrarCalendario: (url) =>
      handled(async () => {
        await calendarioValido(url)
        await borrarCalendario(url, { fetch: getFetch() })
        for (const clave of cache.keys()) if (clave.startsWith(url)) cache.delete(clave)
      }),

    guardarEvento: (evento) =>
      handled(async () => {
        const root = await raiz()
        await calendarioValido(evento?.calendario)
        if (evento.url && !esEventoDe(root, evento.url)) {
          throw new CalendarioError('CalendarioInvalid', 'Evento inválido.')
        }
        if (evento.url) cache.delete(evento.url)
        return guardarEvento(evento, { fetch: getFetch() })
      }),

    borrarEvento: (url, etag) =>
      handled(async () => {
        if (!esEventoDe(await raiz(), url)) throw new CalendarioError('CalendarioInvalid', 'Evento inválido.')
        cache.delete(url)
        await borrarEvento(url, { fetch: getFetch(), etag })
      }),

    /**
     * Preferencias de pantalla: la vista elegida y los calendarios ocultos. Son
     * del socio, no de este equipo: viven en `Aplicaciones/calendario/`.
     */
    config: () => handled(async () => (await leerJson(await configUrl(), { fetch: getFetch() })) ?? {}),

    guardarConfig: (config) =>
      handled(async () => {
        const limpia = {
          vista: typeof config?.vista === 'string' ? config.vista : 'mes',
          ocultos: Array.isArray(config?.ocultos) ? config.ocultos.filter((u) => typeof u === 'string') : [],
        }
        await guardarJson(await configUrl(), limpia, { fetch: getFetch() })
      }),
  }
}
