import { useEffect, useRef } from 'react'
import { EditorView, minimalSetup } from 'codemirror'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { vistaEnVivo } from './vivo.js'

/**
 * La nota, renderizada y editable ahí mismo (CodeMirror; ver vivo.js). No
 * controlado: `texto` se carga al montar y cada cambio se avisa con
 * `onChange`. Devolverle el texto en cada tecla podría pisar lo recién
 * escrito; para reemplazarlo entero se vuelve a montar con otra `key`.
 */
export default function EditorMovil({ texto, onChange, autoFocus, nombre, ruta, clavePosicion, resolver, onSeguirEnlace }) {
  const contenedor = useRef(null)
  // Cambian sin recrear el editor.
  const props = useRef({})
  props.current = { ruta, resolver, onSeguirEnlace, onChange }

  useEffect(() => {
    const clave = `notas:cursor:${clavePosicion}`
    let guardada = null
    try {
      guardada = localStorage.getItem(clave)
    } catch {
      // Sin almacenamiento local se parte desde el comienzo.
    }
    const vista = new EditorView({
      doc: texto,
      extensions: [
        minimalSetup,
        // GFM: tablas, tareas y tachado.
        markdown({ base: markdownLanguage }),
        EditorView.lineWrapping,
        vistaEnVivo(() => props.current),
        // Después de vistaEnVivo, que se queda con los toques en enlaces.
        EditorView.domEventHandlers({
          // iOS enfoca antes de mover el cursor, y al enfocar CodeMirror impone
          // el suyo: lo escrito iba a parar a la posición anterior. El primer
          // toque lo ubica aquí; con el editor ya enfocado, lo hace el sistema.
          mousedown(e, v) {
            if (v.hasFocus || e.button !== 0) return false
            const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }, false)
            e.preventDefault()
            v.dispatch({ selection: { anchor: pos } })
            v.focus()
            return true
          },
        }),
        EditorView.contentAttributes.of({
          spellcheck: 'true',
          autocorrect: 'on',
          autocapitalize: 'sentences',
          lang: 'es',
          'aria-label': `Texto de ${nombre}`,
        }),
        EditorView.updateListener.of((u) => {
          if (u.selectionSet || u.docChanged) {
            try {
              localStorage.setItem(clave, String(u.state.selection.main.head))
            } catch {
              // La posición dura solo mientras la nota está abierta.
            }
          }
          if (u.docChanged) props.current.onChange(u.state.doc.toString())
        }),
      ],
      parent: contenedor.current,
    })

    // El largo es el del documento: CodeMirror cuenta cada salto \r\n como uno.
    const fin = vista.state.doc.length
    const posicion = guardada === null ? (autoFocus ? fin : 0) : Math.min(fin, Math.max(0, Number(guardada) || 0))
    if (posicion) vista.dispatch({ selection: { anchor: posicion } })
    if (autoFocus) vista.focus()
    const cuadro = requestAnimationFrame(() => {
      if (posicion) vista.dispatch({ effects: EditorView.scrollIntoView(posicion, { y: 'center' }) })
    })
    return () => {
      cancelAnimationFrame(cuadro)
      vista.destroy()
    }
    // Solo al montar: el texto inicial no se vuelve a aplicar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div ref={contenedor} className="notas-movil__editor-cm" />
}
