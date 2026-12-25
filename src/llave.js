/**
 * La llave de renovación de la sesión, guardada en el teléfono.
 *
 * Va en IndexedDB y no en localStorage porque se guarda junto a la clave DPoP,
 * un `CryptoKey` que no se puede exportar: sin ella la llave no sirve, así que
 * copiar el texto de la llave a otro equipo no alcanza para usarla.
 */
const ALMACEN = 'sesion'
const ID = 'actual'

function abrir() {
  return new Promise((resolver, fallar) => {
    const pedido = indexedDB.open('movil', 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN)
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => fallar(pedido.error)
  })
}

async function con(modo, fn) {
  const db = await abrir()
  try {
    return await new Promise((resolver, fallar) => {
      const tx = db.transaction(ALMACEN, modo)
      const pedido = fn(tx.objectStore(ALMACEN))
      tx.oncomplete = () => resolver(pedido.result)
      tx.onerror = () => fallar(tx.error)
      tx.onabort = () => fallar(tx.error)
    })
  } finally {
    db.close()
  }
}

export const leerLlave = () => con('readonly', (a) => a.get(ID))
export const guardarLlave = (datos) => con('readwrite', (a) => a.put(datos, ID))
export const borrarLlave = () => con('readwrite', (a) => a.delete(ID))
