import { useEffect, useRef } from 'react'
import { EditorView, minimalSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { vistaEnVivo } from './vivo.js'

export default function EditorMovil({ texto, onChange, autoFocus, nombre, ruta, clavePosicion, resolver, onSeguirEnlace }) {
    const contenedor = useRef(null)
    const vistaRef = useRef(null)
    const onChangeRef = useRef(onChange)
    const sincronizando = useRef(false)
    const enlacesRef = useRef({})
    enlacesRef.current = { ruta, resolver, onSeguirEnlace }

    onChangeRef.current = onChange

    useEffect(() => {
        const clave = `notas:cursor:${clavePosicion}`
        let posicion = 0
        try {
            posicion = Math.min(texto.length, Math.max(0, Number(localStorage.getItem(clave)) || 0))
        } catch {
            // El editor sigue funcionando si el almacenamiento local no está disponible.
        }
        const vista = new EditorView({
            doc: texto,
            selection: { anchor: posicion },
            autofocus: autoFocus,
            extensions: [
                minimalSetup,
                markdown(),
                EditorView.lineWrapping,
                vistaEnVivo(() => enlacesRef.current),
                EditorView.contentAttributes.of({
                    spellcheck: 'true',
                    autocorrect: 'on',
                    autocapitalize: 'sentences',
                    lang: 'es',
                    'aria-label': `Texto de ${nombre}`,
                }),
                EditorView.updateListener.of((actualizacion) => {
                    if ((actualizacion.selectionSet || actualizacion.docChanged) && !sincronizando.current) {
                        try {
                            localStorage.setItem(clave, String(actualizacion.state.selection.main.head))
                        } catch {
                            // Sin almacenamiento local, la posición dura solo mientras la nota está abierta.
                        }
                    }
                    if (actualizacion.docChanged && !sincronizando.current) {
                        onChangeRef.current(actualizacion.state.doc.toString())
                    }
                }),
            ],
            parent: contenedor.current,
        })

        vistaRef.current = vista
        const cuadro = requestAnimationFrame(() => {
            vista.dispatch({ effects: EditorView.scrollIntoView(posicion, { y: 'center' }) })
        })
        return () => {
            cancelAnimationFrame(cuadro)
            vista.destroy()
            vistaRef.current = null
        }
    }, [])

    useEffect(() => {
        const vista = vistaRef.current
        if (!vista || vista.state.doc.toString() === texto) return

        sincronizando.current = true
        try {
            vista.dispatch({
                changes: { from: 0, to: vista.state.doc.length, insert: texto },
            })
        } finally {
            sincronizando.current = false
        }
    }, [texto])

    return <div ref={contenedor} className="notas-movil__editor-cm" />
}