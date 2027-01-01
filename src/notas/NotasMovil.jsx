import { useCallback, useEffect, useRef, useState } from 'react'
import { contextoNotas } from '../host.js'
import { EXTENSION, YaExiste, ConflictoPod, crearVault, leerConfig, guardarConfig } from '../vendor/notas/vault.js'
import { borrarBorrador, borrarBorradoresBajo, guardarBorrador, leerBorrador } from '../vendor/notas/borradores.js'
import { hayConflicto } from '../vendor/notas/sincronia.js'
import { carpetaDe, nombreDe, resolverEnlace, rutaParaNueva } from '../vendor/notas/wikilinks.js'
import EditorMovil from './EditorMovil.jsx'
import './notas.css'

/**
 * Notas en el celular: las mismas notas que la app de notas y espacio
 * (`Documentos/`, Markdown), con una interfaz para el teléfono: una carpeta
 * a la vez y una nota a pantalla completa, que se ve renderizada y se edita
 * ahí mismo. Al entrar se abre la última que se usó.
 *
 * Guardado como en notas: cada cambio queda al instante como borrador en
 * este equipo y se sube al pod unos segundos después de dejar de escribir,
 * al volver a la lista o al salir de la app. Si el pod cambió desde otro
 * lado, se decide mirando el texto (ver vendor/notas/sincronia.js).
 */

const ESPERA_GUARDADO_MS = 3000
const REINTENTO_MS = 30000

const sinExtension = (nombre) => nombre.replace(/\.md$/i, '')

/** `nota`: ruta de una nota que abrir de entrada (la manda Archivos). */
export default function NotasMovil({ session, nota = null }) {
  const [ctx, setCtx] = useState(null)
  const [error, setError] = useState(null)
  const [carpeta, setCarpeta] = useState('')
  const [abierta, setAbierta] = useState(() => nota && { ruta: nota, editar: false }) // { ruta, editar, restaurada }
  const guardadoConfigRef = useRef(Promise.resolve())

  useEffect(() => {
    let cancelado = false
    setCtx(null)
    contextoNotas()
      .then(async (c) => {
        const config = await leerConfig(c.app, c.fetch)
        if (cancelado) return
        setCtx({ ...c, vault: crearVault(c.documentos, c.fetch) })
        // La que se pidió abrir manda sobre la última.
        if (!nota && config.ultima) {
          setCarpeta(carpetaDe(config.ultima))
          setAbierta({ ruta: config.ultima, editar: false, restaurada: true })
        }
      })
      .catch((err) => !cancelado && setError(err?.message ?? String(err)))
    return () => {
      cancelado = true
    }
    // `nota` solo cuenta al entrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.webId])

  if (error) return <div className="notas-movil__vacio">{error}</div>
  if (!ctx) return <div className="notas-movil__vacio">Abriendo tus notas…</div>

  // El archivo es el mismo del escritorio: se relee para no pisar lo demás que guarda.
  function recordarUltima(ultima) {
    guardadoConfigRef.current = guardadoConfigRef.current.then(async () =>
      guardarConfig(ctx.app, { ...(await leerConfig(ctx.app, ctx.fetch)), ultima }, ctx.fetch),
    )
  }

  function abrirNota(ruta, editar = false) {
    setCarpeta(carpetaDe(ruta))
    setAbierta({ ruta, editar })
    recordarUltima(ruta)
  }

  function cerrarNota() {
    setCarpeta(carpetaDe(abierta.ruta))
    setAbierta(null)
  }

  return abierta ? (
    <Nota
      key={abierta.ruta}
      vault={ctx.vault}
      ruta={abierta.ruta}
      editarAlAbrir={abierta.editar}
      onAbrir={abrirNota}
      onCerrar={cerrarNota}
      onBorrada={() => {
        recordarUltima(null)
        cerrarNota()
      }}
      // La última pudo borrarse o moverse en otro equipo: se muestra la lista, no un error.
      onNoExiste={abierta.restaurada ? cerrarNota : null}
    />
  ) : (
    <Lista
      vault={ctx.vault}
      carpeta={carpeta}
      onCarpeta={setCarpeta}
      onAbrir={abrirNota}
    />
  )
}

/* ─────────────── Lista de una carpeta ─────────────── */

function Lista({ vault, carpeta, onCarpeta, onAbrir }) {
  const [entradas, setEntradas] = useState(null)
  const [error, setError] = useState(null)

  const cargar = useCallback(async () => {
    try {
      setEntradas(await vault.listar(carpeta))
      setError(null)
    } catch (err) {
      setError(err?.message ?? String(err))
    }
  }, [vault, carpeta])

  useEffect(() => {
    setEntradas(null)
    void cargar()
  }, [cargar])

  // Volver a la app relee la carpeta: otro equipo pudo haber creado algo.
  useEffect(() => {
    const alVolver = () => document.visibilityState === 'visible' && void cargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [cargar])

  const nueva = async () => {
    const nombre = window.prompt('Nombre de la nota')?.trim()
    if (!nombre) return
    if (nombre.includes('/')) {
      setError('El nombre no puede llevar «/».')
      return
    }
    const titulo = sinExtension(nombre)
    const ruta = `${carpeta}${titulo}${EXTENSION}`
    try {
      await vault.crearNota(ruta, `# ${titulo}\n\n`)
      onAbrir(ruta, true)
    } catch (err) {
      setError(err instanceof YaExiste ? `Ya hay una nota «${titulo}» aquí.` : (err?.message ?? String(err)))
    }
  }

  const titulo = carpeta ? carpeta.slice(0, -1).split('/').pop() : 'Notas'
  const padre = carpeta ? carpetaDe(carpeta.slice(0, -1)) : null

  return (
    <div className="notas-movil">
      <header className="notas-movil__cabecera">
        {padre !== null && (
          <button className="notas-movil__btn" onClick={() => onCarpeta(padre)} aria-label="Volver a la carpeta anterior">
            ‹
          </button>
        )}
        <h1 className="notas-movil__titulo">{titulo}</h1>
        <button className="notas-movil__btn" onClick={() => void cargar()} aria-label="Recargar">
          ⟳
        </button>
      </header>

      {error && (
        <div className="notas-movil__aviso">
          {error}
          <button className="notas-movil__btn" onClick={() => setError(null)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}

      <div className="notas-movil__lista">
        {entradas === null ? (
          <p className="notas-movil__nada">Cargando…</p>
        ) : entradas.length === 0 ? (
          <p className="notas-movil__nada">{carpeta ? 'Esta carpeta está vacía.' : 'Todavía no tienes notas.'}</p>
        ) : (
          <ul>
            {entradas.map((e) => (
              <li key={e.ruta}>
                <button
                  className="notas-movil__entrada"
                  onClick={() => (e.carpeta ? onCarpeta(e.ruta) : onAbrir(e.ruta, false))}
                >
                  <span className="notas-movil__icono" aria-hidden>
                    {e.carpeta ? '▸' : '·'}
                  </span>
                  <span className={`notas-movil__nombre${e.carpeta ? ' is-carpeta' : ''}`}>
                    {e.carpeta ? e.nombre : sinExtension(e.nombre)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button className="notas-movil__crear" onClick={() => void nueva()} aria-label="Nueva nota">
        +
      </button>
    </div>
  )
}

/* ─────────────── Una nota ─────────────── */

function Nota({ vault, ruta, editarAlAbrir, onAbrir, onCerrar, onBorrada, onNoExiste }) {
  const [texto, setTexto] = useState(null)
  const [version, setVersion] = useState(0) // sube al reemplazar el texto desde fuera del editor
  const [estado, setEstado] = useState('guardado') // guardado | pendiente | guardando | error
  const [conflicto, setConflicto] = useState(null) // { enPod, etag }
  const [error, setError] = useState(null)
  const [copiado, setCopiado] = useState(false)

  // Lo último que se sabe del pod: su ETag y su texto (la base de lo que se escribe).
  const etagRef = useRef(null)
  const baseRef = useRef(null)
  const textoRef = useRef(null)
  const temporizador = useRef(null)
  const guardandoRef = useRef(false)

  const programar = useCallback((ms) => {
    clearTimeout(temporizador.current)
    temporizador.current = setTimeout(() => void guardarRef.current(), ms)
  }, [])

  const guardar = useCallback(
    async ({ forzar = false } = {}) => {
      clearTimeout(temporizador.current)
      const mio = textoRef.current
      if (mio == null || guardandoRef.current) return
      if (!forzar && mio === baseRef.current) {
        setEstado('guardado')
        return
      }
      guardandoRef.current = true
      setEstado('guardando')
      try {
        let etag
        try {
          etag = await vault.guardarNota(ruta, mio, { etag: etagRef.current, forzar })
        } catch (err) {
          if (!(err instanceof ConflictoPod)) throw err
          // Un 412 no siempre es otro equipo (ETag debilitado, guardado en
          // vuelo): se mira el texto antes de molestar.
          const enPod = await vault.leerNota(ruta)
          if (enPod && hayConflicto({ enPod: enPod.texto, base: baseRef.current, mio })) {
            setConflicto({ enPod: enPod.texto, etag: enPod.etag })
            setEstado('pendiente')
            return
          }
          etag = await vault.guardarNota(ruta, mio, { etag: enPod?.etag ?? null, nueva: !enPod })
        }
        etagRef.current = etag
        baseRef.current = mio
        if (textoRef.current === mio) {
          borrarBorrador(vault.base, ruta)
          setEstado('guardado')
        } else {
          programar(ESPERA_GUARDADO_MS)
        }
      } catch {
        setEstado('error')
        programar(REINTENTO_MS)
      } finally {
        guardandoRef.current = false
      }
    },
    [vault, ruta, programar],
  )
  const guardarRef = useRef(guardar)
  guardarRef.current = guardar

  const onNoExisteRef = useRef(onNoExiste)
  onNoExisteRef.current = onNoExiste

  // Al abrir: el pod, y si hay un borrador de este equipo, decidir con él.
  useEffect(() => {
    let cancelado = false
    vault
      .leerNota(ruta)
      .then((enPod) => {
        if (cancelado) return
        if (!enPod) {
          if (onNoExisteRef.current) return onNoExisteRef.current()
          setError('Esta nota ya no existe.')
          return
        }
        etagRef.current = enPod.etag
        baseRef.current = enPod.texto
        const borrador = leerBorrador(vault.base, ruta)
        let inicial = enPod.texto
        if (borrador && borrador.texto !== enPod.texto) {
          if (hayConflicto({ enPod: enPod.texto, base: borrador.original, mio: borrador.texto })) {
            setConflicto({ enPod: enPod.texto, etag: enPod.etag })
          }
          inicial = borrador.texto
          setEstado('pendiente')
          programar(0)
        } else if (borrador) {
          borrarBorrador(vault.base, ruta)
        }
        textoRef.current = inicial
        setTexto(inicial)
      })
      .catch((err) => !cancelado && setError(err?.message ?? String(err)))
    return () => {
      cancelado = true
    }
  }, [vault, ruta, programar])

  // Salir de la app (o bloquear el teléfono) sube lo pendiente.
  useEffect(() => {
    const alOcultar = () => document.visibilityState === 'hidden' && void guardarRef.current()
    document.addEventListener('visibilitychange', alOcultar)
    return () => {
      document.removeEventListener('visibilitychange', alOcultar)
      clearTimeout(temporizador.current)
    }
  }, [])

  const cambiar = (nuevo) => {
    textoRef.current = nuevo
    setTexto(nuevo)
    setEstado('pendiente')
    guardarBorrador(vault.base, ruta, { texto: nuevo, etag: etagRef.current, original: baseRef.current })
    if (!conflicto) programar(ESPERA_GUARDADO_MS)
  }

  const volver = async () => {
    if (!conflicto) await guardar()
    onCerrar()
  }

  const borrar = async () => {
    if (!window.confirm(`¿Borrar «${nombreDe(ruta)}»? No se puede deshacer.`)) return
    clearTimeout(temporizador.current)
    try {
      await vault.borrar(ruta)
      borrarBorradoresBajo(vault.base, ruta)
      onBorrada()
    } catch (err) {
      setError(err?.message ?? String(err))
    }
  }

  const copiarNota = async () => {
    try {
      await navigator.clipboard.writeText(textoRef.current ?? '')
      setCopiado(true)
    } catch {
      setError('No se pudo copiar la nota.')
    }
  }

  const usarDelPod = () => {
    etagRef.current = conflicto.etag
    baseRef.current = conflicto.enPod
    textoRef.current = conflicto.enPod
    setTexto(conflicto.enPod)
    setVersion((v) => v + 1)
    borrarBorrador(vault.base, ruta)
    setConflicto(null)
    setEstado('guardado')
  }

  const quedarmeConLaMia = async () => {
    setConflicto(null)
    await guardar({ forzar: true })
  }

  // Todas las rutas del vault, solo cuando hace falta resolver un enlace.
  const rutasRef = useRef(null)
  const seguirEnlace = async (destino) => {
    try {
      rutasRef.current ??= await vault.listarTodo()
      const hallada = resolverEnlace(destino, ruta, rutasRef.current)
      if (hallada) {
        await guardar()
        onAbrir(hallada)
        return
      }
      const nueva = rutaParaNueva(destino, ruta)
      if (!window.confirm(`«${nombreDe(nueva)}» todavía no existe. ¿Crearla?`)) return
      await guardar()
      await vault.crearNota(nueva, `# ${nombreDe(nueva)}\n\n`)
      onAbrir(nueva, true)
    } catch (err) {
      setError(err?.message ?? String(err))
    }
  }

  // Un <details> no se cierra solo al tocar fuera.
  const menu = useRef(null)
  useEffect(() => {
    const alTocar = (e) => {
      if (menu.current?.open && !menu.current.contains(e.target)) menu.current.open = false
    }
    document.addEventListener('pointerdown', alTocar)
    return () => document.removeEventListener('pointerdown', alTocar)
  }, [])

  const etiquetaEstado = { pendiente: 'Sin guardar', guardando: 'Guardando…', error: 'Sin conexión, reintentando' }[estado]

  return (
    <div className="notas-movil">
      <header className="notas-movil__cabecera">
        <button className="notas-movil__btn" onClick={() => void volver()} aria-label="Volver a la lista">
          ‹
        </button>
        <h1 className="notas-movil__titulo notas-movil__titulo--nota">{nombreDe(ruta)}</h1>
        {etiquetaEstado && <span className="notas-movil__estado">{etiquetaEstado}</span>}
        <details className="notas-movil__menu" ref={menu}>
          <summary className="notas-movil__btn" aria-label="Más opciones" onClick={() => setCopiado(false)}>
            ⋯
          </summary>
          <div className="notas-movil__menu-panel">
            <button type="button" disabled={texto == null} onClick={() => void copiarNota()}>
              <span aria-live="polite">
                {copiado ? '✓ Texto copiado' : 'Copiar texto completo'}
              </span>
            </button>
            <button type="button" onClick={() => void borrar()}>
              Eliminar nota…
            </button>
          </div>
        </details>
      </header>

      {conflicto && (
        <div className="notas-movil__aviso notas-movil__aviso--conflicto">
          <span>Esta nota cambió en otro equipo.</span>
          <span className="notas-movil__acciones">
            <button className="notas-movil__btn" onClick={usarDelPod}>
              Usar la del pod
            </button>
            <button className="notas-movil__btn" onClick={() => void quedarmeConLaMia()}>
              Quedarme con la mía
            </button>
          </span>
        </div>
      )}

      {error && (
        <div className="notas-movil__aviso">
          {error}
          <button className="notas-movil__btn" onClick={() => setError(null)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}

      {texto == null ? (
        !error && <p className="notas-movil__nada">Abriendo…</p>
      ) : (
        <EditorMovil
          key={version}
          texto={texto}
          onChange={cambiar}
          autoFocus={editarAlAbrir}
          nombre={nombreDe(ruta)}
          ruta={ruta}
          clavePosicion={`${vault.base}:${ruta}`}
          // Sin la lista todavía no se sabe si falta: se muestra como un enlace normal.
          resolver={(destino, origen) => (rutasRef.current ? resolverEnlace(destino, origen, rutasRef.current) : destino)}
          onSeguirEnlace={seguirEnlace}
        />
      )}
    </div>
  )
}
