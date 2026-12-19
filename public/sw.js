/*
 * Service worker de espacio móvil: deja abrir la app sin conexión.
 *
 * Solo guarda lo de este mismo origen (el HTML y los assets con hash), y
 * siempre intenta la red primero para no quedarse con una versión vieja.
 * Lo que va al pod no pasa por aquí: los datos se leen siempre en vivo.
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
