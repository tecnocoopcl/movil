/**
 * El «disco» del almacén de Mensajes (src/vendor/almacen): los chats y lo que
 * espera salir, en IndexedDB y por cuenta. Aparte de la base de la sesión
 * (`src/llave.js`), para poder borrarlo sin tocarla.
 */
const TABLA = 'documentos'

let conexion = null

function abrir() {
  conexion ??= new Promise((resolver, fallar) => {
    const pedido = indexedDB.open('movil-mensajes', 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(TABLA)
    pedido.onsuccess = () => {
      // iOS corta la conexión con la app en segundo plano.
      pedido.result.onclose = () => (conexion = null)
      resolver(pedido.result)
    }
    pedido.onerror = () => fallar(pedido.error)
  }).catch((err) => {
    conexion = null
    throw err
  })
  return conexion
}

async function con(modo, fn) {
  const intentar = async () => {
    const db = await abrir()
    return new Promise((resolver, fallar) => {
      const tx = db.transaction(TABLA, modo)
      const pedido = fn(tx.objectStore(TABLA))
      tx.oncomplete = () => resolver(pedido?.result)
      tx.onerror = () => fallar(tx.error)
      tx.onabort = () => fallar(tx.error)
    })
  }
  try {
    return await intentar()
  } catch {
    // La conexión pudo haberse cortado sin avisar: una segunda oportunidad con otra.
    conexion = null
    return intentar()
  }
}

/** Las claves de una cuenta empiezan así; un WebID no lleva espacios. */
const prefijo = (webId) => `${webId} `

export function discoDe(webId) {
  const clave = (nombre) => prefijo(webId) + nombre
  return {
    leer: async (nombre) => (await con('readonly', (t) => t.get(clave(nombre)))) ?? null,
    // El texto se pide al escribir: con dos escrituras seguidas, la última lleva lo más nuevo.
    escribir: async (nombre, texto) => void (await con('readwrite', (t) => t.put(texto(), clave(nombre)))),
    async apartar(nombre) {
      const texto = await this.leer(nombre)
      await con('readwrite', (t) => {
        t.put(texto, clave(`${nombre}.danado`))
        return t.delete(clave(nombre))
      })
    },
  }
}

export const borrarDisco = (webId) =>
  con('readwrite', (t) => t.delete(IDBKeyRange.bound(prefijo(webId), `${prefijo(webId)}\uffff`)))
