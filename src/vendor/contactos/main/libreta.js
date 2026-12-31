import { randomUUID } from '../../almacen/nodo.js'
import { ContactosError, ordenarContactos, prepararContacto } from '../shared/index.js'

/**
 * La libreta: un solo `contactos.json` en el pod, con copia en el equipo.
 *
 * Cada cambio vuelve a leer el archivo y escribe con `If-Match`, para no pisar
 * lo que se haya guardado desde otro equipo. Un archivo ilegible es un error,
 * no una libreta vacía: si no, el siguiente guardado borraría a todos.
 *
 * La copia sirve para leer sin internet, que es justo cuando se usa LoRa.
 *
 * @param {object} deps
 * @param {() => Promise<string>} deps.getUrl `Aplicaciones/contactos/contactos.json`
 * @param {() => typeof fetch} deps.getFetch
 * @param {{ leer: () => Promise<unknown>, guardar: (contactos: unknown) => Promise<void> }} deps.copia
 */
export function crearLibreta({ getUrl, getFetch, copia }) {
  const validos = (datos) =>
    (Array.isArray(datos?.contactos) ? datos.contactos : [])
      .filter((c) => typeof c?.id === 'string' && typeof c?.nombre === 'string')
      .map((c) => ({
        id: c.id,
        nombre: c.nombre,
        propio: c.propio === true,
        webIds: Array.isArray(c.webIds) ? c.webIds.filter((w) => typeof w === 'string') : [],
        lora: Array.isArray(c.lora) ? c.lora.filter((n) => typeof n === 'string') : [],
        nota: typeof c.nota === 'string' ? c.nota : '',
      }))

  async function leerPod() {
    const res = await getFetch()(await getUrl(), { headers: { accept: 'application/json' }, cache: 'no-store' })
    if (res.status === 404) return { contactos: [], etag: null, existe: false }
    if (!res.ok) throw new ContactosError(`No se pudieron leer tus contactos (${res.status}).`)
    let datos
    try {
      datos = await res.json()
    } catch {
      throw new ContactosError('contactos.json está dañado en tu pod; no se cambió nada.')
    }
    return { contactos: validos(datos), etag: res.headers.get('etag'), existe: true }
  }

  async function escribirPod(contactos, { etag, existe }) {
    const condicion = existe ? (etag ? { 'if-match': etag } : {}) : { 'if-none-match': '*' }
    const res = await getFetch()(await getUrl(), {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...condicion },
      body: JSON.stringify({ contactos }, null, 2),
    })
    if (res.status === 412) return false
    if (!res.ok) throw new ContactosError(`No se pudieron guardar tus contactos (${res.status}).`)
    return true
  }

  // Los cambios van en fila; si otro equipo escribió entremedio, se reintenta sobre lo nuevo.
  let fila = Promise.resolve()
  function cambiar(aplicar) {
    const hacer = async () => {
      for (let intento = 0; intento < 3; intento++) {
        const actual = await leerPod()
        const { contactos, resultado } = aplicar(actual.contactos)
        if (await escribirPod(contactos, actual)) {
          await copia.guardar(contactos)
          return resultado
        }
      }
      throw new ContactosError('Tus contactos están cambiando desde otro equipo. Intenta de nuevo.')
    }
    const esta = fila.then(hacer, hacer)
    fila = esta.catch(() => {})
    return esta
  }

  return {
    async lista() {
      try {
        const { contactos } = await leerPod()
        await copia.guardar(contactos)
        return { contactos: ordenarContactos(contactos), copia: false }
      } catch (err) {
        const guardados = await copia.leer()
        if (!guardados) throw err
        return { contactos: ordenarContactos(validos({ contactos: guardados })), copia: true }
      }
    },
    guardar(id, datos) {
      const limpio = prepararContacto(datos)
      return cambiar((contactos) => {
        if (id && !contactos.some((c) => c.id === id)) throw new ContactosError('Ese contacto ya no existe.')
        const contacto = { id: id ?? randomUUID(), ...limpio }
        return {
          contactos: id ? contactos.map((c) => (c.id === id ? contacto : c)) : [...contactos, contacto],
          resultado: contacto,
        }
      })
    },
    /** Suma un nodo a un contacto sin tocar lo demás. */
    agregarNodo(id, nodo) {
      return cambiar((contactos) => {
        const actual = contactos.find((c) => c.id === id)
        if (!actual) throw new ContactosError('Ese contacto ya no existe.')
        const contacto = { id, ...prepararContacto({ ...actual, lora: [...actual.lora, nodo] }) }
        return { contactos: contactos.map((c) => (c.id === id ? contacto : c)), resultado: contacto }
      })
    },
    borrar(id) {
      return cambiar((contactos) => ({ contactos: contactos.filter((c) => c.id !== id), resultado: undefined }))
    },
  }
}
