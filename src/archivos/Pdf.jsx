import { useEffect, useRef, useState } from 'react'

/**
 * Un PDF, página por página, con pdf.js: en iOS un PDF dentro de un `<iframe>`
 * muestra solo la primera página. Se carga al abrir el primero.
 *
 * Solo tienen dibujo las páginas a la vista y sus vecinas: iOS limita la
 * memoria de los `<canvas>` y con un PDF largo cerraría la app.
 */
export default function Pdf({ data }) {
  const [doc, setDoc] = useState(null) // { pdf, proporcion }
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelado = false
    let tarea = null
    abrir(data, (t) => (tarea = t))
      .then((abierto) => !cancelado && setDoc(abierto))
      .catch((err) => {
        if (cancelado) return
        setError(err?.name === 'PasswordException' ? 'Este PDF tiene contraseña. Descárgalo para abrirlo.' : 'No se pudo mostrar este PDF. Descárgalo para abrirlo.')
      })
    return () => {
      cancelado = true
      void tarea?.destroy()
    }
  }, [data])

  if (error) return <div className="archivos__empty">{error}</div>
  if (!doc) return <div className="archivos__empty">Abriendo el PDF…</div>
  return (
    <div className="amovil__pdf">
      {Array.from({ length: doc.pdf.numPages }, (_, i) => (
        <Pagina key={i} pdf={doc.pdf} numero={i + 1} proporcion={doc.proporcion} />
      ))}
    </div>
  )
}

async function abrir(data, alEmpezar) {
  const [pdfjs, { default: worker }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  // Una copia: pdf.js se queda con los bytes que recibe.
  const tarea = pdfjs.getDocument({ data: data.slice() })
  alEmpezar(tarea)
  const pdf = await tarea.promise
  const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 })
  return { pdf, proporcion: width / height }
}

function Pagina({ pdf, numero, proporcion }) {
  const caja = useRef(null)
  const [cerca, setCerca] = useState(false)
  const [forma, setForma] = useState(proporcion)

  useEffect(() => {
    const visor = caja.current.closest('.archivos-viewer__body')
    const observador = new IntersectionObserver(([e]) => setCerca(e.isIntersecting), { root: visor, rootMargin: '100% 0px' })
    observador.observe(caja.current)
    return () => observador.disconnect()
  }, [])

  useEffect(() => {
    if (!cerca) return
    let cancelado = false
    let dibujo = null
    const lienzo = document.createElement('canvas')
    void (async () => {
      const pagina = await pdf.getPage(numero)
      if (cancelado) return
      const base = pagina.getViewport({ scale: 1 })
      setForma(base.width / base.height)
      const ancho = caja.current.clientWidth * Math.min(window.devicePixelRatio || 1, 3)
      const viewport = pagina.getViewport({ scale: ancho / base.width })
      lienzo.width = Math.round(viewport.width)
      lienzo.height = Math.round(viewport.height)
      dibujo = pagina.render({ canvas: lienzo, viewport })
      await dibujo.promise
      if (!cancelado) caja.current.replaceChildren(lienzo)
    })().catch((err) => {
      if (!cancelado) console.warn(`No se pudo dibujar la página ${numero}: ${err.message}`)
    })
    return () => {
      cancelado = true
      dibujo?.cancel()
      lienzo.remove()
      // Safari no suelta la memoria de un canvas hasta que se achica.
      lienzo.width = 0
      lienzo.height = 0
    }
  }, [cerca, pdf, numero])

  return <div ref={caja} className="amovil__pagina" style={{ aspectRatio: forma }} role="img" aria-label={`Página ${numero}`} />
}
