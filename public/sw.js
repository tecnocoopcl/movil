/*
 * Service worker de espacio móvil: deja abrir la app sin conexión.
 *
 * Solo guarda lo de este mismo origen (el HTML y los assets con hash), y
 * siempre intenta la red primero para no quedarse con una versión vieja.
 * Lo que va al pod no pasa por aquí: los datos se leen siempre en vivo.
 *
 * También muestra los avisos del calendario y de los mensajes que manda la API
 * (`src/avisos.js`).
 */
const CACHE = 'espacio-movil-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  event.respondWith(
    fetch(request)
      .then((respuesta) => {
        if (respuesta.ok) {
          const copia = respuesta.clone()
          void caches.open(CACHE).then((cache) => cache.put(request, copia))
        }
        return respuesta
      })
      .catch(() => caches.match(request).then((r) => r ?? caches.match('./'))),
  )
})

// `badge` es la silueta que Android pone en la barra de estado.
const mostrar = (titulo, opciones) =>
  self.registration.showNotification(titulo, { icon: './icono-192.png', badge: './aviso.png', ...opciones })

self.addEventListener('push', (event) => {
  let aviso = {}
  try {
    aviso = event.data?.json() ?? {}
  } catch {
    // Igual hay que mostrar algo: el navegador castiga los push mudos.
  }
  event.waitUntil(
    aviso.tipo === 'mensaje'
      ? avisarMensaje(aviso)
      : mostrar(aviso.titulo ?? 'Tienes un evento', {
          body: aviso.texto ?? '',
          tag: aviso.etiqueta,
          data: aviso.evento && aviso.dia ? `#aviso/${aviso.dia}/${aviso.evento}` : '',
        }),
  )
})

/** iOS da de baja a quien recibe un push y no muestra nada, aunque la app esté abierta. */
const HAY_QUE_MOSTRAR = /iPhone|iPad|Macintosh/.test(self.navigator.userAgent) && !/Chrome|Firefox/.test(self.navigator.userAgent)

/** `{ para, actor, chat, nuevo }`: quién escribió y en qué chat; el texto no viene. */
async function avisarMensaje({ para, actor, chat, nuevo }) {
  const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  // Las que estén abiertas lo traen al tiro (`src/mensajes/servicio.js`).
  for (const v of ventanas) v.postMessage({ mensajeNuevo: true })
  if (!HAY_QUE_MOSTRAR && ventanas.some((v) => v.visibilityState === 'visible')) return
  const nombre = nombreDe(actor)
  const grupo = await chatGuardado(para, chat).catch(() => null)
  await mostrar(nuevo ? `${nombre} te agregó a un chat` : `Mensaje nuevo de ${nombre}`, {
    body: grupo?.titulo ?? '',
    // Uno por chat: el siguiente lo reemplaza y vuelve a sonar.
    tag: `mensaje|${chat}`,
    renotify: true,
    data: `mensajes#c=${encodeURIComponent(chat)}`,
  })
}

function nombreDe(webId) {
  try {
    return decodeURIComponent(new URL(webId).pathname.split('/')[1]) || 'alguien'
  } catch {
    return 'alguien'
  }
}

/** El chat en la copia de este teléfono (`src/mensajes/disco.js`), si ya está. */
function chatGuardado(webId, raiz) {
  return new Promise((resolver, fallar) => {
    const pedido = indexedDB.open('movil-mensajes')
    // Aún no existe: crearla aquí la dejaría sin su tabla.
    pedido.onupgradeneeded = () => pedido.transaction.abort()
    pedido.onerror = () => fallar(pedido.error)
    pedido.onsuccess = () => {
      const db = pedido.result
      const lista = db.transaction('documentos').objectStore('documentos').get(`${webId} chats`)
      lista.onerror = () => fallar(lista.error)
      lista.onsuccess = () => {
        db.close()
        const { valor } = JSON.parse(lista.result ?? '{}')
        resolver(valor?.chats?.find((c) => c.raiz === raiz) ?? null)
      }
    }
  })
}

/** Abre el evento o el chat en la app: en la ventana que ya esté, o en una nueva. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const aviso = event.notification.data ?? ''
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const ventana = ventanas[0]
      if (!ventana) return self.clients.openWindow(`./${aviso}`)
      ventana.postMessage({ aviso })
      return ventana.focus()
    }),
  )
})
