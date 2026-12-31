/**
 * La carpeta abierta, en el hash de `/archivos`:
 *
 *   #                         raíz del pod principal
 *   #/Documentos/Fotos/       una carpeta del pod principal (tal como en el pod)
 *   #u=<url>                  una carpeta de otro pod (propio o compartido)
 *   #ver=favoritos            favoritos
 *   #ver=compartido           lo compartido, conmigo y por mí
 *
 * En el hash y no en la ruta: así los nombres de las carpetas del socio no
 * viajan al servidor de la página al recargar.
 */
const SECCIONES = ['favoritos', 'compartido']
const RAIZ = '/archivos'

const conBarra = (url) => (url.endsWith('/') ? url : `${url}/`)

/** `{ seccion, url? }`, o `null` si se está en otra app. */
export function leerRuta(raizPod) {
  if (window.location.pathname.replace(/\/$/, '') !== RAIZ) return null
  const hash = window.location.hash.slice(1)
  const ver = /^ver=(.+)$/.exec(hash)?.[1]
  if (SECCIONES.includes(ver)) return { seccion: ver }
  try {
    if (hash.startsWith('u=')) return { seccion: 'pod', url: conBarra(new URL(decodeURIComponent(hash.slice(2))).href) }
    if (hash.startsWith('/') && hash !== '/') return { seccion: 'pod', url: conBarra(new URL(`.${hash}`, raizPod).href) }
  } catch {
    // Una dirección rota: se abre la raíz.
  }
  return { seccion: 'pod', url: raizPod }
}

function direccionDe({ seccion, url }, raizPod) {
  if (seccion !== 'pod') return `${RAIZ}#ver=${seccion}`
  if (!url || url === raizPod) return RAIZ
  if (raizPod && url.startsWith(raizPod)) return `${RAIZ}#/${url.slice(raizPod.length)}`
  return `${RAIZ}#u=${encodeURIComponent(url)}`
}

export function irA(ruta, raizPod) {
  const destino = direccionDe(ruta, raizPod)
  if (destino !== window.location.pathname + window.location.hash) window.history.pushState(null, '', destino)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
