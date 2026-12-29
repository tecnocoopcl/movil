import { useEffect, useState } from 'react'
import { iniciarDesplazamiento, irArriba, recordarPosicion, restaurarPosicion } from './desplazamiento.js'

// Router mínimo, sin dependencias, como el de musica. Navegar con pushState y
// no con recargas importa: una recarga corta lo que suena.
//
//   /                          portada
//   /buscar                    búsqueda (?q=&pagina=)
//   /<cuenta>                  las series de un autor
//   /<cuenta>/<serie>          una serie
//   /<cuenta>/<serie>/<pieza>  una pieza
//
// En GitHub Pages cada cuenta, serie y pieza tiene su propio HTML (lo escribe
// scripts/paginas.js al construir); lo publicado después llega por 404.html.
export function parseRuta({ pathname, search }) {
  const partes = pathname.split('/').filter(Boolean).map(decodeURIComponent)
  if (partes.shift() !== 'audioteca') return { vista: 'no-encontrada' }
  const q = new URLSearchParams(search)
  const pagina = Number(q.get('pagina')) || 1
  if (partes.length === 0) return { vista: 'inicio', pagina }
  if (partes[0] === 'buscar' && partes.length === 1) return { vista: 'buscar', q: q.get('q') ?? '', pagina }
  if (partes.length === 1) return { vista: 'autor', cuenta: partes[0] }
  if (partes.length === 2) return { vista: 'serie', cuenta: partes[0], serie: partes[1] }
  if (partes.length === 3) return { vista: 'pieza', cuenta: partes[0], serie: partes[1], pieza: partes[2] }
  return { vista: 'no-encontrada' }
}

const NAVEGAR = 'audioteca:navegar'

export function conPrefijo(href) {
  if (href === '/audioteca' || href.startsWith('/audioteca/')) return href
  return `/audioteca${href === '/' ? '' : href}`
}

// Cada entrada del historial guarda en su `state` un identificador (para
// recordar su desplazamiento) y la dirección de la página anterior (`desde`),
// para que un enlace hacia ella retroceda en vez de abrirla de nuevo.
let entrada = null

const direccion = () => window.location.pathname + window.location.search
const nuevaEntrada = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

function leerRuta() {
  return { ...parseRuta(window.location), desde: window.history.state?.desde ?? null }
}

export function navegar(href) {
  const url = new URL(conPrefijo(href), window.location.origin)
  const destino = url.pathname + url.search
  if (destino === direccion()) return
  const desde = direccion()
  recordarPosicion(entrada)
  entrada = nuevaEntrada()
  window.history.pushState({ entrada, desde }, '', destino)
  window.dispatchEvent(new Event(NAVEGAR))
}

/** La ruta actual, con `desde`. En el servidor (prerender) se pasa `ubicacion`. */
export function useRuta(ubicacion) {
  // `desde` depende del historial de este navegador: se lee después de hidratar.
  const [ruta, setRuta] = useState(() => parseRuta(ubicacion ?? window.location))

  useEffect(() => {
    let actual

    function mostrar() {
      actual = direccion()
      setRuta(leerRuta())
    }

    function identificar() {
      entrada = window.history.state?.entrada
      if (entrada) return
      entrada = nuevaEntrada()
      window.history.replaceState({ ...window.history.state, entrada }, '')
    }

    function onNavegar() {
      mostrar()
      irArriba()
    }

    function onPop() {
      if (direccion() === actual) {
        // Solo cambió el ancla («Saltar al contenido»): es la misma vista.
        identificar()
        mostrar()
        return
      }
      recordarPosicion(entrada)
      identificar()
      mostrar()
      restaurarPosicion(entrada)
    }

    identificar()
    mostrar()
    const terminar = iniciarDesplazamiento()
    window.addEventListener(NAVEGAR, onNavegar)
    window.addEventListener('popstate', onPop)
    return () => {
      terminar()
      window.removeEventListener(NAVEGAR, onNavegar)
      window.removeEventListener('popstate', onPop)
    }
  }, [])

  return ruta
}

/** Un clic sin teclas: Ctrl/Cmd+clic y clic central abren una pestaña nueva. */
export function esClicSimple(e) {
  return !(e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
}

// <a> que navega sin recargar. Ctrl/Cmd+clic y clic central siguen abriendo
// una pestaña nueva, como cualquier enlace.
export function Link({ href, onClick, ...props }) {
  function handleClick(e) {
    onClick?.(e)
    if (e.defaultPrevented || !esClicSimple(e)) return
    e.preventDefault()
    navegar(href)
  }
  return <a href={conPrefijo(href)} onClick={handleClick} {...props} />
}

/** href con los parámetros que no están vacíos. */
export function conParametros(ruta, parametros) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(parametros)) if (v && !(k === 'pagina' && v === 1)) q.set(k, v)
  const s = q.toString()
  return s ? `${ruta}?${s}` : ruta
}
