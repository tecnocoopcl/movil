/*
 * Service worker de espacio móvil: deja abrir la app sin conexión.
 *
 * Solo guarda lo de este mismo origen (el HTML y los assets con hash), y
 * siempre intenta la red primero para no quedarse con una versión vieja.
 * Lo que va al pod no pasa por aquí: los datos se leen siempre en vivo.
 *
 * También muestra los avisos del calendario que manda la API (`src/avisos.js`).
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

self.addEventListener('push', (event) => {
  let aviso = {}
  try {
    aviso = event.data?.json() ?? {}
  } catch {
    // Igual hay que mostrar algo: el navegador castiga los push mudos.
  }
  event.waitUntil(
    self.registration.showNotification(aviso.titulo ?? 'Tienes un evento', {
      body: aviso.texto ?? '',
      icon: './icono-192.png',
      tag: aviso.etiqueta,
      data: aviso.evento && aviso.dia ? `#aviso/${aviso.dia}/${aviso.evento}` : '',
    }),
  )
})

/** Abre el evento en la app: en la ventana que ya esté, o en una nueva. */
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
