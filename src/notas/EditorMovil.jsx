import { useEffect, useRef } from 'react'
import { EditorView, minimalSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { vistaEnVivo } from './vivo.js'

export default function EditorMovil({ texto, onChange, autoFocus, nombre, ruta, resolver, onSeguirEnlace }) {
    const contenedor = useRef(null)
    const vistaRef = useRef(null)
    const onChangeRef = useRef(onChange)
    const sincronizando = useRef(false)
    const enlacesRef = useRef({})
    enlacesRef.current = { ruta, resolver, onSeguirEnlace }

    onChangeRef.current = onChange

    useEffect(() => {
        const vista = new EditorView({
            doc: texto,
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
                    if (actualizacion.docChanged && !sincronizando.current) {
                        onChangeRef.current(actualizacion.state.doc.toString())
                    }
                }),
            ],
            parent: contenedor.current,
        })

        vistaRef.current = vista
        return () => {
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