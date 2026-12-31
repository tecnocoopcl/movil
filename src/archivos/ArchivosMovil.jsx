import { useCallback, useEffect, useRef, useState } from 'react'
import { contextoArchivos } from '../host.js'
import { resultado } from '../vendor/archivos/componentes/resultado.js'
import ShareDialog from '../vendor/archivos/componentes/ShareDialog.jsx'
import Viewer, { previewKind } from '../vendor/archivos/componentes/Viewer.jsx'
import * as pod from '../vendor/archivos/pod/archivos.js'
import {
  displayName,
  extensionForMediaType,
  fileExtension,
  formatBytes,
  parentContainerUrl,
} from '../vendor/archivos/vendor/espacio/paths.js'
import { podLabel } from '../vendor/archivos/vendor/espacio/pods.js'
import { nombreCorto } from '../vendor/solid-core/cooperativa.js'
import { guardar } from './guardar.js'
import { irA, leerRuta } from './ruta.js'
import '../vendor/archivos/archivos.css'
import './archivos.css'

/**
 * Archivos en el celular: todo el pod del socio, sus favoritos y lo
 * compartido. Las operaciones, el visor y el diálogo de compartir son los de
 * la app archivos (`src/vendor/archivos/`); la lista es propia: una carpeta a
 * la vez, y lo que se puede hacer con cada cosa en una hoja que sube desde
 * abajo.
 */

const PESTANAS = [
  { seccion: 'pod', nombre: 'Mi pod' },
  { seccion: 'favoritos', nombre: 'Favoritos' },
  { seccion: 'compartido', nombre: 'Compartido' },
]

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-CL') : null)
const detalle = (...partes) => partes.filter(Boolean).join(' · ')

/** Con extensión aunque el recurso no la tenga (el `README` de la raíz del pod). */
function nombreDe(item) {
  if (item.isContainer || fileExtension(item.name)) return item.name
  const ext = item.mediaType ? extensionForMediaType(item.mediaType) : null
  return ext ? `${item.name}.${ext}` : item.name
}

/** «foto.jpg», «foto (2).jpg»: iOS llama `image.jpg` a todas las fotos que se sacan al momento. */
function sinRepetir(archivos) {
  const usados = new Set()
  return archivos.map((archivo) => {
    const punto = archivo.name.lastIndexOf('.')
    const [base, ext] = punto > 0 ? [archivo.name.slice(0, punto), archivo.name.slice(punto)] : [archivo.name, '']
    let nombre = archivo.name
    for (let n = 2; usados.has(nombre); n += 1) nombre = `${base} (${n})${ext}`
    usados.add(nombre)
    return nombre === archivo.name ? archivo : new File([archivo], nombre, { type: archivo.type })
  })
}

export default function ArchivosMovil({ session, onNota }) {
  const [pods, setPods] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelado = false
    contextoArchivos()
      .then((ctx) => {
        if (cancelado) return
        pod.usarCuenta({ webId: ctx.webId, pods: ctx.pods.map((url) => ({ url })) })
        setPods(ctx.pods)
      })
      .catch((err) => !cancelado && setError(err?.message ?? String(err)))
    return () => {
      cancelado = true
    }
  }, [session?.webId])

  if (error) return <p className="amovil__nada">{error}</p>
  if (!pods) return <p className="amovil__nada">Abriendo tu pod…</p>
  return <Gestor pods={pods} onNota={onNota} />
}

let contador = 0

function Gestor({ pods, onNota }) {
  const raiz = pods[0]
  const [ruta, setRuta] = useState(() => leerRuta(raiz) ?? { seccion: 'pod', url: raiz })
  const [entradas, setEntradas] = useState(null)
  const [error, setError] = useState(null)
  const [favoritos, setFavoritos] = useState(null)
  const [conmigo, setConmigo] = useState(null)
  const [porMi, setPorMi] = useState(null)
  const [errorCompartido, setErrorCompartido] = useState(null)
  const [viendo, setViendo] = useState(null)
  const [compartiendo, setCompartiendo] = useState(null)
  const [hoja, setHoja] = useState(null) // { titulo, acciones }
  const [traslados, setTraslados] = useState([]) // { id, nombre, sube, pct?, error?, archivo? }
  const selector = useRef(null)

  const enPod = ruta.seccion === 'pod'
  const podPropio = enPod ? pods.find((p) => ruta.url.startsWith(p)) : null
  // Lo que compartió otro socio se ve y se baja; no se cambia desde aquí.
  const soloLee = enPod && !podPropio
  const enPortada = !enPod || ruta.url === raiz

  const ir = (nueva) => irA(nueva, raiz)

  /* --- Navegación --- */

  const rutaRef = useRef(ruta)
  rutaRef.current = ruta
  const viendoRef = useRef(null)
  viendoRef.current = viendo

  useEffect(() => {
    const alCambiar = () => {
      const nueva = leerRuta(raiz)
      if (!nueva) return
      const actual = rutaRef.current
      const misma = nueva.seccion === actual.seccion && nueva.url === actual.url
      // El visor suma una entrada al historial: «atrás» lo cierra y nada más.
      setViendo(null)
      setHoja(null)
      if (misma && viendoRef.current) return
      setError(null)
      setRuta(nueva)
    }
    window.addEventListener('popstate', alCambiar)
    return () => window.removeEventListener('popstate', alCambiar)
  }, [raiz])

  const ver = (item) => {
    if (!viendoRef.current) window.history.pushState({ visor: true }, '', window.location.href)
    setViendo(item)
  }
  const cerrarVisor = useCallback(() => {
    if (window.history.state?.visor) window.history.back()
    else setViendo(null)
  }, [])

  const abrir = (item) => (item.isContainer ? ir({ seccion: 'pod', url: item.url }) : ver(item))

  const subirUnNivel = () => {
    const tope = podPropio ?? conmigo?.find((c) => c.isContainer && ruta.url.startsWith(c.url))?.url
    const padre = tope ? parentContainerUrl(ruta.url, tope) : null
    if (padre) ir({ seccion: 'pod', url: padre })
    else ir({ seccion: podPropio ? 'pod' : 'compartido' })
  }

  /* --- Datos --- */

  // Una respuesta vieja que llega tarde no debe pisar una más nueva.
  const pedido = useRef(0)
  const cargar = useCallback(async () => {
    const { seccion, url } = rutaRef.current
    if (seccion !== 'pod') return
    const id = (pedido.current += 1)
    const r = await resultado(() => pod.listar(url))
    if (id !== pedido.current) return
    if (r.ok) setEntradas(r.value)
    else {
      setEntradas((previas) => previas ?? [])
      setError(r.error.message)
    }
  }, [])

  // Una lectura a la vez: la primera puede crear el buzón, y no hay que crearlo dos veces.
  const leyendo = useRef(null)
  const cargarCompartido = useCallback(() => {
    leyendo.current ??= (async () => {
      const [a, b] = await Promise.all([resultado(pod.compartidosConmigo), resultado(pod.compartidoPorMi)])
      if (a.ok) setConmigo(a.value)
      if (b.ok) setPorMi(b.value)
      setErrorCompartido([a, b].find((r) => !r.ok)?.error.message ?? null)
    })().finally(() => (leyendo.current = null))
    return leyendo.current
  }, [])

  const cargarFavoritos = useCallback(async () => {
    const r = await resultado(pod.favoritos)
    if (r.ok) setFavoritos(r.value)
    else setError(r.error.message)
  }, [])

  // Lo que se está viendo; `ruta` es un objeto nuevo en cada navegación.
  useEffect(() => {
    pedido.current += 1
    setEntradas(null)
    if (ruta.seccion === 'pod') void cargar()
    else if (ruta.seccion === 'compartido') void cargarCompartido()
    else void cargarFavoritos()
  }, [ruta, cargar, cargarCompartido, cargarFavoritos])

  // Al abrir la app, después de la carpeta: los favoritos (para la hoja) y el
  // buzón, que se crea la primera vez para que otros puedan avisar.
  useEffect(() => {
    void cargarFavoritos()
    void cargarCompartido()
  }, [cargarFavoritos, cargarCompartido])

  useEffect(() => {
    const alVolver = () => document.visibilityState === 'visible' && void cargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [cargar])

  /** Hace un cambio y, si resulta, vuelve a leer la carpeta. */
  const cambiar = async (accion) => {
    setError(null)
    const r = await resultado(accion)
    if (!r.ok) setError(r.error.message)
    await cargar()
  }

  /* --- Subir y bajar --- */

  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])

  const anotar = (id, cambios) => setTraslados((ts) => ts.map((t) => (t.id === id ? { ...t, ...cambios } : t)))
  const quitar = (id) => setTraslados((ts) => ts.filter((t) => t.id !== id))

  const subir = async (elegidos) => {
    const destino = ruta.url
    const grandes = elegidos.filter((f) => f.size > pod.MAX_UPLOAD_BYTES)
    if (grandes.length > 0) {
      window.alert(`El máximo por archivo es ${formatBytes(pod.MAX_UPLOAD_BYTES)}. No se suben:\n\n${grandes.map((f) => f.name).join('\n')}`)
    }
    const archivos = sinRepetir(elegidos.filter((f) => f.size <= pod.MAX_UPLOAD_BYTES))
    if (archivos.length === 0) return
    const conocidos = new Set((entradas ?? []).map((e) => e.name))
    const repetidos = new Set(archivos.filter((f) => conocidos.has(f.name)).map((f) => f.name))
    if (repetidos.size > 0) {
      const cuales = repetidos.size === 1 ? `«${[...repetidos][0]}» ya existe` : `${repetidos.size} de estos archivos ya existen`
      if (!window.confirm(`${cuales} en esta carpeta. ¿Reemplazar?`)) return
    }
    const nuevos = archivos.map((archivo) => ({ id: (contador += 1), nombre: archivo.name, sube: true }))
    setTraslados((ts) => [...ts, ...nuevos])
    // De a uno: varias subidas a la vez compiten por la misma conexión.
    for (const [i, archivo] of archivos.entries()) {
      const { id } = nuevos[i]
      const r = await resultado(() => pod.subir(destino, archivo, { reemplazar: repetidos.has(archivo.name) }))
      if (r.ok) quitar(id)
      else {
        anotar(id, { error: r.error.message })
        // Se pasó a otra app: aquí ya no hay dónde mostrarlo.
        if (!montado.current) window.alert(`No se pudo subir «${archivo.name}»: ${r.error.message}`)
      }
    }
    if (rutaRef.current.url === destino) await cargar()
  }

  const bajar = async (item) => {
    const id = (contador += 1)
    setTraslados((ts) => [...ts, { id, nombre: nombreDe(item) }])
    const r = await resultado(() =>
      pod.bajar(item.url, nombreDe(item), (recibido, total) => anotar(id, { pct: total ? Math.round((recibido / total) * 100) : null })),
    )
    if (!r.ok) return anotar(id, { error: r.error.message })
    if (!montado.current) return
    if (await guardar(r.value)) quitar(id)
    else anotar(id, { archivo: r.value })
  }

  /* --- Acciones --- */

  const nuevaCarpeta = () => {
    const nombre = window.prompt('Nombre de la carpeta')?.trim()
    if (nombre) void cambiar(() => pod.crearCarpeta(ruta.url, nombre))
  }

  const renombrar = (item) => {
    const nombre = window.prompt('Nuevo nombre', item.name)?.trim()
    if (nombre && nombre !== item.name) void cambiar(() => pod.renombrar(item, ruta.url, nombre))
  }

  const borrar = (item) => {
    if (!window.confirm(`¿Borrar ${item.isContainer ? 'la carpeta' : 'el archivo'} «${item.name}»? No se puede deshacer.`)) return
    void cambiar(() => pod.borrar(item))
  }

  const alternarFavorito = async (item) => {
    const r = await resultado(() => pod.alternarFavorito({ url: item.url, name: nombreDe(item), isContainer: item.isContainer }))
    if (r.ok) setFavoritos(r.value)
    else setError(r.error.message)
  }

  const quitarCompartido = async (item) => {
    if (!window.confirm(`¿Quitar «${item.name}» de tu lista?\n\nNo se borra: sigue en el pod de quien lo compartió.`)) return
    const r = await resultado(() => pod.quitarCompartido(item))
    if (!r.ok) setErrorCompartido(r.error.message)
    else void cargarCompartido()
  }

  const opcionesDe = (item, { listado = false, recibido = false } = {}) => {
    const mio = pods.some((p) => item.url.startsWith(p))
    const marcado = favoritos?.some((f) => f.url === item.url)
    setHoja({
      titulo: nombreDe(item),
      acciones: [
        !item.isContainer && { texto: 'Descargar', hacer: () => void bajar(item) },
        mio && { texto: 'Compartir…', hacer: () => setCompartiendo(item) },
        favoritos && { texto: marcado ? 'Quitar de favoritos' : 'Agregar a favoritos', hacer: () => void alternarFavorito(item) },
        listado && mio && !item.isContainer && { texto: 'Renombrar…', hacer: () => renombrar(item) },
        listado && mio && { texto: 'Borrar…', peligro: true, hacer: () => borrar(item) },
        recibido && { texto: 'Quitar de la lista…', hacer: () => void quitarCompartido(item) },
      ].filter(Boolean),
    })
  }

  /** Una nota de `Documentos/`: su ruta para la app Notas. */
  const notaDe = (item) => {
    const documentos = `${raiz}Documentos/`
    return item.url.startsWith(documentos) && /\.md$/i.test(item.url) ? decodeURIComponent(item.url.slice(documentos.length)) : null
  }

  /* --- Vista --- */

  const fila = (item, meta, opciones) => (
    <li key={item.url} className="amovil__fila">
      <button className="amovil__abrir" onClick={() => abrir(item)}>
        <span className="amovil__icono" aria-hidden>
          {item.isContainer ? '📁' : '📄'}
        </span>
        <span className="amovil__textos">
          <span className="amovil__nombre">{nombreDe(item)}</span>
          {meta && <span className="amovil__meta">{meta}</span>}
        </span>
      </button>
      <button className="amovil__btn" onClick={() => opcionesDe(item, opciones)} aria-label={`Opciones de ${nombreDe(item)}`}>
        ⋯
      </button>
    </li>
  )

  const lista = (items, vacio, meta, opciones) =>
    items === null ? (
      <p className="amovil__nada">Cargando…</p>
    ) : items.length === 0 ? (
      <p className="amovil__nada">{vacio}</p>
    ) : (
      <ul>{items.map((item) => fila(item, meta(item), opciones))}</ul>
    )

  const aviso = error ?? (ruta.seccion === 'compartido' ? errorCompartido : null)
  const archivos = (entradas ?? []).filter((e) => !e.isContainer)
  const lugar = viendo ? archivos.findIndex((e) => e.url === viendo.url) : -1
  const nota = viendo && notaDe(viendo)

  return (
    <div className="archivos-movil">
      <header className="amovil__cabecera">
        {!enPortada && (
          <button className="amovil__btn" onClick={subirUnNivel} aria-label="Volver a la carpeta anterior">
            ‹
          </button>
        )}
        <h1 className="amovil__titulo">
          {enPortada ? 'Archivos' : ruta.url === podPropio ? podLabel(ruta.url, raiz) : displayName(ruta.url)}
        </h1>
        <button className="amovil__btn" onClick={() => (setError(null), setRuta({ ...ruta }))} aria-label="Recargar">
          ⟳
        </button>
      </header>

      {enPortada && (
        <nav className="amovil__pestanas" aria-label="Archivos">
          {PESTANAS.map((p) => (
            <button
              key={p.seccion}
              onClick={() => ir({ seccion: p.seccion })}
              aria-current={ruta.seccion === p.seccion ? 'page' : undefined}
            >
              {p.nombre}
            </button>
          ))}
        </nav>
      )}

      {aviso && (
        <div className="amovil__aviso" role="alert">
          {aviso}
          <button className="amovil__btn" onClick={() => (setError(null), setErrorCompartido(null))} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}

      <div className="amovil__lista" key={ruta.seccion + (ruta.url ?? '')}>
        {enPod && (
          <>
            {ruta.url === raiz && pods.length > 1 && (
              <ul>
                {pods.slice(1).map((url) => (
                  <li key={url} className="amovil__fila">
                    <button className="amovil__abrir" onClick={() => ir({ seccion: 'pod', url })}>
                      <span className="amovil__icono" aria-hidden>
                        🗄️
                      </span>
                      <span className="amovil__textos">
                        <span className="amovil__nombre">{podLabel(url, raiz)}</span>
                        <span className="amovil__meta">Otro de tus pods</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {lista(
              entradas,
              'Esta carpeta está vacía.',
              (e) => !e.isContainer && detalle(typeof e.size === 'number' && formatBytes(e.size), fecha(e.modifiedAt)),
              { listado: true },
            )}
          </>
        )}
        {ruta.seccion === 'favoritos' &&
          lista(favoritos, 'Marca lo que abras seguido: ⋯ › Agregar a favoritos.', (f) => !pods.some((p) => f.url.startsWith(p)) && 'Compartido')}
        {ruta.seccion === 'compartido' && (
          <>
            <h2 className="amovil__subtitulo">Conmigo</h2>
            {lista(conmigo ?? (errorCompartido ? [] : null), 'Nadie te ha compartido nada todavía.', (c) => detalle(nombreCorto(c.from), fecha(c.sharedAt)), {
              recibido: true,
            })}
            <h2 className="amovil__subtitulo">Por mí</h2>
            {lista(porMi ?? (errorCompartido ? [] : null), 'Todavía no compartes nada con nadie.', (c) => {
              const personas = Object.entries(c.to)
              const sinAvisar = personas.filter(([, estado]) => !estado.notified).length
              return detalle(personas.map(([webId]) => nombreCorto(webId)).join(', '), sinAvisar > 0 && `${sinAvisar} sin avisar`)
            })}
          </>
        )}
      </div>

      {traslados.length > 0 && (
        <ul className="amovil__traslados" aria-label="Subidas y descargas">
          {traslados.map((t) => (
            <li key={t.id}>
              <span className="amovil__nombre">
                {t.sube ? '↑' : '↓'} {t.nombre}
              </span>
              {t.error ? (
                <button className="amovil__btn" onClick={() => quitar(t.id)}>
                  Cerrar
                </button>
              ) : t.archivo ? (
                <button className="amovil__btn" onClick={async () => (await guardar(t.archivo)) && quitar(t.id)}>
                  Guardar
                </button>
              ) : (
                <span className="amovil__meta">{t.sube ? 'subiendo…' : t.pct == null ? 'bajando…' : `${t.pct}%`}</span>
              )}
              {t.error && <span className="amovil__fallo">{t.error}</span>}
            </li>
          ))}
        </ul>
      )}

      {enPod && !soloLee && (
        <button
          className="amovil__crear"
          aria-label="Agregar"
          onClick={() =>
            setHoja({
              titulo: 'Agregar a esta carpeta',
              acciones: [
                { texto: 'Subir archivos o fotos…', hacer: () => selector.current?.click() },
                { texto: 'Nueva carpeta…', hacer: nuevaCarpeta },
              ],
            })
          }
        >
          +
        </button>
      )}
      <input
        ref={selector}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const elegidos = [...e.target.files]
          e.target.value = ''
          void subir(elegidos)
        }}
      />

      {hoja && <Hoja {...hoja} onCerrar={() => setHoja(null)} />}

      {compartiendo && (
        <ShareDialog
          entry={compartiendo}
          displayName={nombreDe(compartiendo)}
          onClose={() => {
            setCompartiendo(null)
            void cargarCompartido()
          }}
        />
      )}

      {viendo && (
        <Viewer
          key={viendo.url}
          entry={viendo}
          fileName={nombreDe(viendo)}
          onToggleExpanded={() => {}}
          onOpen={(destino) => {
            if (destino.isContainer) ir({ seccion: 'pod', url: destino.url })
            else if (previewKind(destino)) setViendo(destino)
            else void bajar(destino)
          }}
          onPrev={lugar > 0 ? () => setViendo(archivos[lugar - 1]) : undefined}
          onNext={lugar >= 0 && lugar < archivos.length - 1 ? () => setViendo(archivos[lugar + 1]) : undefined}
          onDownload={() => void bajar(viendo)}
          onNotas={nota ? () => onNota(nota) : undefined}
          onClose={cerrarVisor}
        />
      )}
    </div>
  )
}

/** Hoja de acciones, desde abajo. Se cierra tocando fuera. */
function Hoja({ titulo, acciones, onCerrar }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="amovil__hoja"
      aria-label={titulo}
      onClose={onCerrar}
      onClick={(e) => e.target === e.currentTarget && onCerrar()}
    >
      <div className="amovil__hoja-interior">
        <p className="amovil__hoja-titulo">{titulo}</p>
        {acciones.map((a) => (
          <button
            key={a.texto}
            className={`amovil__accion${a.peligro ? ' is-peligro' : ''}`}
            onClick={() => {
              onCerrar()
              a.hacer()
            }}
          >
            {a.texto}
          </button>
        ))}
        <button className="amovil__accion amovil__accion--cancelar" onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </dialog>
  )
}
