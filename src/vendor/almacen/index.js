import { isDeepStrictEqual } from './nodo.js'

/**
 * Datos de una app en este equipo, con respaldo en el pod (ADR-054).
 *
 * La app lee y escribe aquí, siempre en el equipo y al instante. Un documento
 * con `ruta` además se sincroniza con ese archivo del pod; sin `ruta` se queda
 * en el equipo. Toda la E/S llega inyectada.
 */

export class AlmacenError extends Error {
  name = 'AlmacenError'
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

/** Lo que cambió aquí se queda; lo que no, toma lo del pod. */
export const elegir3 = (base, local, remoto) => (isDeepStrictEqual(local, base) ? remoto : local)

const INTENTOS = 3

class Documento {
  #disco
  #nombre
  #ruta
  #mezclar
  #valor
  /** Lo último que se supo igual en el equipo y en el pod; `null` si nunca. */
  #base = null
  #pendiente = false
  #carga = null
  #turno = Promise.resolve()

  constructor(disco, nombre, { ruta = null, vacio, mezclar }) {
    this.#disco = disco
    this.#nombre = nombre
    this.#ruta = ruta
    this.#mezclar = mezclar
    this.#valor = vacio
  }

  #cargar() {
    this.#carga ??= (async () => {
      const texto = await this.#disco.leer(this.#nombre)
      if (texto === null) return
      try {
        const { valor, base, pendiente } = JSON.parse(texto)
        if (valor === undefined) throw new Error('sin valor')
        this.#valor = valor
        this.#base = base ?? null
        this.#pendiente = pendiente === true
      } catch {
        // Se aparta en vez de pisarlo: puede tener cambios sin respaldar.
        await this.#disco.apartar(this.#nombre)
      }
    })()
    // Un disco que falló se vuelve a leer: seguir con el valor vacío lo borraría.
    this.#carga.catch(() => (this.#carga = null))
    return this.#carga
  }

  #guardar() {
    return this.#disco.escribir(this.#nombre, () =>
      JSON.stringify({ valor: this.#valor, ...(this.#ruta ? { base: this.#base, pendiente: this.#pendiente } : {}) }))
  }

  async leer() {
    await this.#cargar()
    return this.#valor
  }

  async pendiente() {
    await this.#cargar()
    return this.#pendiente
  }

  /** `fn` recibe el valor y devuelve el nuevo, sin modificar el anterior. Al resolverse ya está en el disco. */
  async cambiar(fn) {
    await this.#cargar()
    const nuevo = fn(this.#valor)
    if (isDeepStrictEqual(nuevo, this.#valor)) return this.#valor
    this.#valor = nuevo
    this.#pendiente = this.#ruta !== null
    await this.#guardar()
    return nuevo
  }

  /**
   * Baja lo del pod, lo mezcla y sube el resultado con `If-Match`. Devuelve si
   * cambió algo en el equipo. Lo que se escriba mientras tanto queda pendiente.
   */
  sincronizar(pod) {
    const esta = this.#turno.then(() => this.#sincronizar(pod))
    this.#turno = esta.catch(() => {})
    return esta
  }

  async #sincronizar({ base: raiz, fetch }) {
    await this.#cargar()
    const url = new URL(this.#ruta, raiz).href
    let cambio = false
    for (let intento = 0; intento < INTENTOS; intento++) {
      const res = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' })
      const existe = res.status !== 404
      if (existe) {
        if (!res.ok) throw new AlmacenError(`El pod respondió ${res.status} al leer ${this.#ruta}.`, res.status)
        const remoto = await res.json().catch(() => {
          throw new AlmacenError(`${this.#ruta} está dañado en tu pod; no se cambió nada.`)
        })
        const mezcla = this.#mezclar(this.#base, this.#valor, remoto)
        if (!isDeepStrictEqual(mezcla, this.#valor)) {
          this.#valor = mezcla
          cambio = true
        }
        const antes = this.#pendiente
        const igual = isDeepStrictEqual(remoto, this.#base)
        this.#base = remoto
        this.#pendiente = !isDeepStrictEqual(this.#valor, remoto)
        if (cambio || !igual || antes !== this.#pendiente) await this.#guardar()
      } else if (this.#base !== null) {
        // Alguien lo borró del pod: lo de aquí se vuelve a subir, no se borra.
        this.#pendiente = true
      }
      if (!this.#pendiente) return cambio

      const enviado = this.#valor
      const etag = res.headers.get('etag')
      const condicion = !existe ? { 'if-none-match': '*' } : etag ? { 'if-match': etag } : {}
      const put = await fetch(url, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...condicion },
        body: JSON.stringify(enviado, null, 2),
      })
      if (put.status === 412) continue
      if (!put.ok) throw new AlmacenError(`El pod respondió ${put.status} al guardar ${this.#ruta}.`, put.status)
      this.#base = enviado
      this.#pendiente = !isDeepStrictEqual(this.#valor, enviado)
      await this.#guardar()
      return cambio
    }
    throw new AlmacenError(`${this.#ruta} está cambiando desde otro equipo; se reintenta luego.`)
  }
}

/** Trabajo por hacer cuando haya conexión. Sobrevive a cerrar la app y respeta el orden dentro de cada `grupo`. */
class Cola {
  #documento
  #hacer
  #procesando = null

  constructor(documento, hacer) {
    this.#documento = documento
    this.#hacer = hacer
  }

  leer() {
    return this.#documento.leer()
  }

  async agregar(tarea) {
    await this.#documento.cambiar((t) => [...t, tarea])
  }

  async quitar(id) {
    await this.#documento.cambiar((t) => t.filter((x) => x.id !== id))
  }

  async reintentar(id) {
    await this.#documento.cambiar((t) => t.map(({ error, ...x }) => (x.id === id || !error ? x : { ...x, error })))
  }

  /** Hace lo que se pueda. Lanza el primer fallo pasajero; lo definitivo queda en la tarea como `error`. */
  procesar(pod) {
    this.#procesando ??= this.#procesar(pod).finally(() => (this.#procesando = null))
    return this.#procesando
  }

  async #procesar(pod) {
    const detenidos = new Set()
    const vistas = new Set()
    let fallo = null
    for (;;) {
      // Se relee en cada vuelta: puede llegar o quitarse algo entremedio.
      const tarea = (await this.leer()).find((t) => !t.error && !vistas.has(t.id) && !detenidos.has(t.grupo))
      if (!tarea) break
      vistas.add(tarea.id)
      const anotar = (datos) =>
        this.#documento.cambiar((t) => t.map((x) => (x.id === tarea.id ? { ...x, ...datos } : x)))
      try {
        await this.#hacer(tarea, pod, anotar)
        await this.quitar(tarea.id)
      } catch (err) {
        if (err.definitivo) await anotar({ error: err.message })
        else {
          detenidos.add(tarea.grupo)
          fallo ??= err
        }
      }
    }
    if (fallo) throw fallo
  }
}

/**
 * @param {object} deps
 * @param {{ leer(nombre: string): Promise<string|null>, escribir(nombre: string, texto: () => string): Promise<void>, apartar(nombre: string): Promise<void> }} deps.disco
 */
export function crearAlmacen({ disco }) {
  const documentos = new Map()
  const documento = (nombre, opciones) => {
    if (!documentos.has(nombre)) documentos.set(nombre, new Documento(disco, nombre, opciones))
    return documentos.get(nombre)
  }
  return {
    documento,
    cola: (nombre, hacer) => new Cola(documento(nombre, { vacio: [] }), hacer),
  }
}
