import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { completar, sugerencias } from '../vendor/contactos/shared/index.js'
import { corta, etiquetaDia, hora } from '../vendor/mensajes/renderer/formato.js'
import { MAX_MENSAJE, agruparPorDia, esMensajeDe, nombreCorto, tituloDelChat } from '../vendor/mensajes/shared/index.js'
import { irA, leerRuta, volver } from './ruta.js'
import { alEntrar, enviar, escuchar, leerContactos, mensajes as servicio, obtenerEstado, reaccionar } from './servicio.js'
import { useDeslizar } from './useDeslizar.js'
import './mensajes.css'

/**
 * Mensajes en el celular: los mismos chats que en espacio, uno a la vez. Los
 * datos y el envío son los del escritorio (`src/vendor/mensajes/`); aquí van la
 * lista, la conversación y el formulario, a pantalla completa.
 *
 * Sin LoRa: la placa se conecta al computador.
 */

const SONDEO_MS = 20_000
const PRIVACIDAD = 'Los mensajes no están cifrados de extremo a extremo: quien administra el servidor podría leerlos.'
const ESTADO = { pendiente: 'Por enviar', error: 'No enviado' }

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const MAS_EMOJIS = [
  '👎', '👏', '🙌', '💪', '🤝', '✊', '👋', '👌', '🔥', '🎉', '✨', '⭐️', '💯', '✅', '❌', '👀', '💜', '💔',
  '😊', '😍', '🥰', '😘', '😎', '😅', '🤣', '😉', '🤔', '😬', '😱', '😭', '😡', '🥳', '😴', '🤯', '🫶',
]

const nombres = (webIds) => webIds.map(nombreCorto).join(', ')

/** Lo escrito y no enviado, por chat, mientras la app esté abierta. */
const borradores = new Map()
/** Y a qué mensaje responde. */
const respuestas = new Map()

export default function MensajesMovil({ session }) {
  const yo = session.webId
  const [ruta, setRuta] = useState(() => leerRuta() ?? { vista: 'lista' })
  const [chats, setChats] = useState(null)
  const [error, setError] = useState(null)
  const [aviso, setAviso] = useState(null) // { raiz, texto }

  const cargar = useCallback(async () => {
    try {
      setChats((await servicio.chats()).chats)
    } catch (err) {
      setError(err.message)
    }
  }, [])

  useEffect(() => {
    void cargar()
    return escuchar((canal, datos) => {
      if (canal === 'mensajes:cambio' || canal === 'mensajes:actualizado') void cargar()
      if (canal === 'mensajes:sin-buzon') {
        setAviso({ raiz: datos.raiz, texto: `${nombres(datos.sinBuzon)} verá el mensaje al abrir el chat, pero no recibirá aviso.` })
      }
    })
  }, [cargar])

  useEffect(() => {
    const alCambiar = () => {
      const nueva = leerRuta()
      if (nueva) setRuta(nueva)
    }
    window.addEventListener('popstate', alCambiar)
    return () => window.removeEventListener('popstate', alCambiar)
  }, [])

  const crear = async (datos) => {
    const { chat, sinBuzon } = await servicio.crear(datos)
    await cargar()
    setAviso(sinBuzon.length ? { raiz: chat.raiz, texto: `${nombres(sinBuzon)} aún no tiene buzón: verá el chat cuando abra espacio.` } : null)
    irA({ vista: 'chat', raiz: chat.raiz }, { reemplazar: true })
  }

  if (ruta.vista === 'nuevo') return <Nuevo onCrear={crear} />
  const chat = ruta.vista === 'chat' ? chats?.find((c) => c.raiz === ruta.raiz) : null
  if (chat) {
    return (
      <Chat key={chat.raiz} yo={yo} chat={chat} aviso={aviso?.raiz === chat.raiz ? aviso.texto : null} onAviso={() => setAviso(null)} />
    )
  }
  return <Lista yo={yo} chats={chats} error={error} />
}

/* ─────────────── Lista ─────────────── */

function Lista({ yo, chats, error }) {
  const { listo, fallo } = useSyncExternalStore(escuchar, obtenerEstado)
  const [recargando, setRecargando] = useState(false)

  useEffect(() => {
    const entrar = () => document.visibilityState === 'visible' && void alEntrar().catch(() => {})
    entrar()
    const t = setInterval(entrar, 60_000)
    document.addEventListener('visibilitychange', entrar)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', entrar)
    }
  }, [])

  const recargar = async () => {
    setRecargando(true)
    await alEntrar({ forzar: true }).catch(() => {})
    setRecargando(false)
  }

  return (
    <div className="msj">
      <header className="msj__cabecera">
        <h1 className="msj__titulo msj__titulo--lista">Mensajes</h1>
        <button className="msj__btn" onClick={() => void recargar()} disabled={recargando} aria-label="Recargar">
          ⟳
        </button>
      </header>
      {(error || fallo) && (
        <p className="msj__aviso" role="status">
          {error ?? 'No se pudo conectar con tu pod. Se muestra lo guardado en este teléfono.'}
        </p>
      )}
      <div className="msj__lista">
        {!chats?.length ? (
          <p className="msj__nada">
            {chats && (listo || fallo) ? 'Aún no tienes chats. Toca + para escribirle a otro socio.' : 'Abriendo tus chats…'}
          </p>
        ) : (
          <ul>
            {chats.map((c) => (
              <li key={c.raiz}>
                <button className="msj__fila" onClick={() => irA({ vista: 'chat', raiz: c.raiz })}>
                  <span className="msj__inicial" aria-hidden>
                    {tituloDelChat(c, yo).slice(0, 1).toUpperCase()}
                  </span>
                  <span className="msj__fila-titulo">{tituloDelChat(c, yo)}</span>
                  <span className="msj__fila-hora">{corta(c.ultimo?.creado ?? c.creado)}</span>
                  <span className="msj__fila-previa">
                    {c.silenciado && 'Silenciado · '}
                    {c.ultimo ? `${c.ultimo.autor === yo ? 'Tú: ' : ''}${c.ultimo.texto}` : 'Sin mensajes'}
                  </span>
                  {c.noLeidos > 0 && (
                    <span className={`msj__cuenta${c.silenciado ? ' is-silenciada' : ''}`} aria-label={`${c.noLeidos} sin leer`}>
                      {c.noLeidos}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button className="msj__crear" onClick={() => irA({ vista: 'nuevo' })} aria-label="Nuevo chat">
        +
      </button>
    </div>
  )
}

/* ─────────────── A quién ─────────────── */

/** Texto libre (usuarios o WebIDs, separados por coma), con los contactos debajo para tocar. */
function CampoPara({ valor, onValor, etiqueta }) {
  const [contactos, setContactos] = useState([])
  const campo = useRef(null)
  useEffect(() => {
    let vigente = true
    leerContactos()
      .then((c) => vigente && setContactos(c))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [])
  const opciones = sugerencias(contactos, valor)

  return (
    <>
      <label className="msj__campo">
        {etiqueta}
        <input
          ref={campo}
          value={valor}
          onChange={(e) => onValor(e.target.value)}
          placeholder="usuario, otro-usuario"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          autoFocus
        />
      </label>
      {opciones.length > 0 && (
        <ul className="msj__contactos" aria-label="Contactos">
          {opciones.map((s) => (
            <li key={s.webId}>
              <button
                type="button"
                onClick={() => {
                  onValor(completar(valor, s.valor))
                  campo.current.focus()
                }}
              >
                <span>{s.nombre}</span>
                <small>{s.valor}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Nuevo({ onCrear }) {
  const [para, setPara] = useState('')
  const [titulo, setTitulo] = useState('')
  const [error, setError] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  const crear = async (e) => {
    e.preventDefault()
    setOcupado(true)
    setError(null)
    try {
      await onCrear({ para, titulo })
    } catch (err) {
      setError(err.message)
      setOcupado(false)
    }
  }

  return (
    <div className="msj">
      <header className="msj__cabecera">
        <button className="msj__btn" onClick={volver} aria-label="Volver a los chats">
          ‹
        </button>
        <h1 className="msj__titulo">Nuevo chat</h1>
      </header>
      <form className="msj__formulario" onSubmit={(e) => void crear(e)}>
        <CampoPara valor={para} onValor={setPara} etiqueta="Para" />
        <label className="msj__campo">
          Nombre del grupo (opcional)
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={80} />
        </label>
        {error && (
          <p className="msj__error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="msj__primario" disabled={ocupado || !para.trim()}>
          {ocupado ? 'Creando…' : 'Crear chat'}
        </button>
        <p className="msj__nota">El chat queda en tu pod. {PRIVACIDAD}</p>
      </form>
    </div>
  )
}

/* ─────────────── Un chat ─────────────── */

/** Con el teclado abierto, el chat ocupa solo lo que queda a la vista: iOS no achica la página. */
function useTeclado() {
  const [estilo, setEstilo] = useState(null)
  useEffect(() => {
    const vista = window.visualViewport
    if (!vista) return
    const medir = () => {
      const abierto = document.activeElement?.matches('input, textarea') && document.documentElement.clientHeight - vista.height > 120
      setEstilo(abierto ? { top: vista.offsetTop, height: vista.height } : null)
    }
    vista.addEventListener('resize', medir)
    vista.addEventListener('scroll', medir)
    return () => {
      vista.removeEventListener('resize', medir)
      vista.removeEventListener('scroll', medir)
    }
  }, [])
  return estilo
}

function Chat({ yo, chat, aviso, onAviso }) {
  const { raiz } = chat
  const [cargado, setCargado] = useState(null) // { mensajes, hayMas }
  const [texto, setTexto] = useState(() => borradores.get(raiz) ?? '')
  const [respuesta, setRespuesta] = useState(() => respuestas.get(raiz) ?? null) // { url, autor, contenido }
  const [error, setError] = useState(null)
  const [desfase, setDesfase] = useState(null) // por qué puede no estar al día
  const [detalles, setDetalles] = useState(false)
  const [elegido, setElegido] = useState(null) // url del mensaje con la hoja abierta
  const [trayendo, setTrayendo] = useState(false)
  const teclado = useTeclado()

  const mostrar = useCallback((r) => setCargado({ mensajes: r.mensajes, hayMas: r.hayMas }), [])
  const refrescar = useCallback(
    async (mas = false) => {
      try {
        mostrar(await servicio.refrescar(raiz, mas))
        setDesfase(null)
      } catch (err) {
        // Lo guardado sigue a la vista: no poder actualizar no es un error de la conversación.
        setDesfase(/\(\d{3}\)/.test(err.message) ? err.message : 'Sin conexión: se muestra lo guardado en este teléfono.')
      }
    },
    [raiz, mostrar],
  )

  // Primero lo de este teléfono; después, lo nuevo del pod.
  useEffect(() => {
    const deAqui = () => servicio.cargar(raiz).then(mostrar).catch((err) => setError(err.message))
    void deAqui()
    return escuchar((canal, datos) => {
      if (canal === 'pasada' || (canal === 'mensajes:actualizado' && datos === raiz)) void deAqui()
      if (canal === 'mensajes:reaccion-rechazada' && datos.raiz === raiz) setError('No se pudo guardar tu reacción.')
    })
  }, [raiz, mostrar])

  useEffect(() => {
    const alDia = () => document.visibilityState === 'visible' && void refrescar()
    alDia()
    const t = setInterval(alDia, SONDEO_MS)
    document.addEventListener('visibilitychange', alDia)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', alDia)
    }
  }, [refrescar])

  // Lo que llega con el chat a la vista queda leído.
  useEffect(() => {
    const leer = () => {
      if (chat.noLeidos && document.visibilityState === 'visible') servicio.leer(raiz).catch((err) => setError(err.message))
    }
    leer()
    document.addEventListener('visibilitychange', leer)
    return () => document.removeEventListener('visibilitychange', leer)
  }, [raiz, chat.noLeidos])

  /* --- Desplazamiento --- */

  const registro = useRef(null)
  const antes = useRef({ alto: 0, primero: null, ultimo: null, abajo: true })
  const lista = cargado?.mensajes ?? []
  const [primero, ultimo] = [lista[0]?.id, lista.at(-1)?.id]
  useLayoutEffect(() => {
    const el = registro.current
    const a = antes.current
    if (a.abajo || (ultimo !== a.ultimo && lista.at(-1)?.autor === yo)) el.scrollTop = el.scrollHeight
    // Los anteriores entran por arriba: lo que se leía no se mueve.
    else if (primero !== a.primero) el.scrollTop += el.scrollHeight - a.alto
    antes.current = { ...a, alto: el.scrollHeight, primero, ultimo }
  }, [primero, ultimo, lista, yo])
  useEffect(() => {
    // Al abrirse el teclado, el último mensaje sigue a la vista.
    const o = new ResizeObserver(() => {
      if (antes.current.abajo) registro.current.scrollTop = registro.current.scrollHeight
    })
    o.observe(registro.current)
    return () => o.disconnect()
  }, [])

  // iOS corre la página para mostrar el campo, y al cerrar el teclado la deja
  // corrida y la conversación pasada de su final. Se arregla tras la animación:
  // antes, la vuelve a mover.
  const conTeclado = teclado !== null
  useEffect(() => {
    if (!conTeclado) return
    return () => {
      setTimeout(() => {
        window.scrollTo(0, 0)
        const el = registro.current
        if (el) el.scrollTop = Math.min(el.scrollTop, el.scrollHeight - el.clientHeight)
      }, 400)
    }
  }, [conTeclado])

  /* --- Escribir --- */

  const escribir = (t) => {
    setTexto(t)
    if (t) borradores.set(raiz, t)
    else borradores.delete(raiz)
  }
  const campo = useRef(null)
  const citar = (m) => {
    setRespuesta(m)
    if (m) respuestas.set(raiz, m)
    else respuestas.delete(raiz)
  }
  const responder = ({ url, autor, contenido }) => {
    citar({ url, autor, contenido })
    // Dentro del gesto: después, iOS no abre el teclado.
    campo.current.focus()
  }
  const irAlCitado = (url) => {
    const el = [...registro.current.querySelectorAll('[data-url]')].find((x) => x.dataset.url === url)
    if (!el) return
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'center', behavior: quieto ? 'auto' : 'smooth' })
    el.animate([{ backgroundColor: 'var(--esp-selected)' }, { backgroundColor: 'transparent' }], { duration: 1600, easing: 'ease-in' })
  }
  const mandar = async () => {
    const t = texto.trim()
    const r = respuesta
    if (!t) return
    setError(null)
    onAviso()
    escribir('')
    citar(null)
    try {
      await enviar(raiz, t, r?.url)
    } catch (err) {
      escribir(t)
      citar(r)
      setError(err.message)
    }
  }
  const abrirHoja = ({ url }) => setElegido(url)
  const enHoja = elegido && lista.find((m) => m.url === elegido && !m.borrado)
  const conError = (promesa) => promesa.catch((err) => setError(err.message))

  return (
    <div className={`msj${teclado ? ' msj--teclado' : ''}`} style={teclado ?? undefined}>
      <header className="msj__cabecera">
        <button className="msj__btn" onClick={volver} aria-label="Volver a los chats">
          ‹
        </button>
        <button className="msj__persona" onClick={() => setDetalles((v) => !v)} aria-expanded={detalles}>
          <h1 className="msj__titulo">{tituloDelChat(chat, yo)}</h1>
          <span>{chat.participantes.length > 2 ? `${chat.participantes.length} personas` : 'Detalles'}</span>
        </button>
      </header>

      {detalles && <Detalles yo={yo} chat={chat} onError={setError} />}

      <div
        className="msj__conversacion"
        ref={registro}
        role="log"
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget
          antes.current.abajo = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
      >
        {cargado?.hayMas ? (
          <button
            className="msj__mas"
            disabled={trayendo}
            onClick={() => {
              setTrayendo(true)
              void refrescar(true).finally(() => setTrayendo(false))
            }}
          >
            {trayendo ? 'Cargando…' : 'Cargar mensajes anteriores'}
          </button>
        ) : (
          <p className="msj__nota msj__nota--centro">{PRIVACIDAD}</p>
        )}
        {agruparPorDia(lista).map((g) => (
          <div key={`${g.dia}-${g.mensajes[0].id}`} className="msj__grupo">
            <div className="msj__dia">{etiquetaDia(g.dia)}</div>
            {g.mensajes.map((m) => {
              const mio = m.autor === yo
              const enElPod = !m.borrado && esMensajeDe(raiz, m.url)
              return (
                <Mensaje key={m.id} mensaje={m} mio={mio} onResponder={enElPod ? responder : null} onMantener={abrirHoja}>
                  <div className="msj__burbuja">
                    {!mio && chat.participantes.length > 2 && <strong>{nombreCorto(m.autor)}</strong>}
                    {m.respuestaA && (
                      <button type="button" className="msj__cita" disabled={!m.cita} onClick={() => irAlCitado(m.cita.url)}>
                        {m.cita ? <Cita yo={yo} mensaje={m.cita} /> : <span>Respuesta a un mensaje anterior</span>}
                      </button>
                    )}
                    <p>{m.contenido}</p>
                    <span className="msj__pie">
                      {hora(m.creado)}
                      {m.estado && ` · ${ESTADO[m.estado]}`}
                    </span>
                  </div>
                  {m.reacciones && <Reacciones yo={yo} reacciones={m.reacciones} onAbrir={() => abrirHoja(m)} />}
                  {m.estado === 'error' && (
                    <div className="msj__fallo">
                      <span>{m.error}</span>
                      <button onClick={() => void conError(servicio.reintentar(raiz, m.id))}>Reintentar</button>
                      <button onClick={() => void conError(servicio.descartar(raiz, m.id))}>Descartar</button>
                    </div>
                  )}
                </Mensaje>
              )
            })}
          </div>
        ))}
      </div>

      {(error || aviso || desfase) && (
        <p className={error ? 'msj__error msj__error--barra' : 'msj__aviso'} role={error ? 'alert' : 'status'}>
          {error ?? aviso ?? desfase}
        </p>
      )}
      {respuesta && (
        <div className="msj__respondiendo">
          <div className="msj__cita">
            <Cita yo={yo} mensaje={respuesta} />
          </div>
          <button type="button" className="msj__btn" onMouseDown={(e) => e.preventDefault()} onClick={() => citar(null)} aria-label="Cancelar respuesta">
            ×
          </button>
        </div>
      )}
      <form
        className="msj__redactar"
        onSubmit={(e) => {
          e.preventDefault()
          void mandar()
        }}
      >
        <textarea
          ref={campo}
          value={texto}
          onChange={(e) => escribir(e.target.value)}
          maxLength={MAX_MENSAJE}
          placeholder="Escribe un mensaje"
          rows={1}
          aria-label="Mensaje"
        />
        {/* Sin quitarle el foco al campo: si no, el teclado se cierra con cada envío. */}
        <button type="submit" className="msj__enviar" disabled={!texto.trim()} onMouseDown={(e) => e.preventDefault()} aria-label="Enviar">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </button>
      </form>

      {enHoja && (
        <Hoja
          yo={yo}
          mensaje={enHoja}
          onCerrar={() => setElegido(null)}
          onReaccion={(emoji) => void conError(reaccionar(raiz, enHoja.url, emoji))}
          onResponder={() => responder(enHoja)}
          onError={setError}
        />
      )}
    </div>
  )
}

/** Los emojis bajo la burbuja, del más usado al menos; tocarlos muestra de quién son. */
function Reacciones({ yo, reacciones, onAbrir }) {
  const cuentas = new Map()
  for (const { emoji } of reacciones) cuentas.set(emoji, (cuentas.get(emoji) ?? 0) + 1)
  const emojis = [...cuentas.keys()].sort((a, b) => cuentas.get(b) - cuentas.get(a))
  const quienes = reacciones.map((r) => `${r.autor === yo ? 'Tú' : nombreCorto(r.autor)} ${r.emoji}`).join(', ')
  return (
    <button type="button" className="msj__reacciones" onClick={onAbrir} aria-label={`Reacciones: ${quienes}`}>
      <span>{emojis.slice(0, 4).join(' ')}</span>
      {reacciones.length > 1 && <small>{reacciones.length}</small>}
    </button>
  )
}

/** Lo que se puede hacer con un mensaje: reaccionar, responder y copiar. */
function Hoja({ yo, mensaje, onCerrar, onReaccion, onResponder, onError }) {
  const dialogo = useRef(null)
  const [mas, setMas] = useState(false)
  useEffect(() => {
    if (!dialogo.current.open) dialogo.current.showModal()
  }, [])

  const reacciones = mensaje.reacciones ?? []
  const mia = reacciones.find((r) => r.autor === yo)?.emoji
  // La propia siempre a la vista, para poder quitarla.
  const rapidos = mia && !EMOJIS.includes(mia) ? [mia, ...EMOJIS.slice(0, -1)] : EMOJIS
  const boton = (emoji) => (
    <button
      key={emoji}
      type="button"
      aria-pressed={emoji === mia}
      aria-label={emoji === mia ? `Quitar ${emoji}` : `Reaccionar con ${emoji}`}
      onClick={() => {
        onReaccion(emoji === mia ? null : emoji)
        onCerrar()
      }}
    >
      {emoji}
    </button>
  )

  return (
    <dialog
      ref={dialogo}
      className="msj__hoja"
      aria-label="Opciones del mensaje"
      onClose={onCerrar}
      onClick={(e) => e.target === e.currentTarget && onCerrar()}
    >
      <div className="msj__hoja-cuerpo">
        <div className="msj__cita">
          <Cita yo={yo} mensaje={mensaje} />
        </div>
        <div className="msj__emojis">
          {rapidos.map(boton)}
          <button type="button" className="msj__emojis-mas" onClick={() => setMas((v) => !v)} aria-expanded={mas} aria-label="Más emojis">
            {mas ? '−' : '+'}
          </button>
          {mas && [...MAS_EMOJIS, ...EMOJIS].filter((e) => !rapidos.includes(e)).map(boton)}
        </div>
        {reacciones.length > 0 && (
          <ul className="msj__quienes" aria-label="Reacciones">
            {reacciones.map((r) => (
              <li key={r.autor}>
                {r.emoji} {r.autor === yo ? 'Tú' : nombreCorto(r.autor)}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="msj__opcion"
          onClick={() => {
            // Cerrada primero: mientras está abierta, el campo no puede tomar el foco.
            dialogo.current.close()
            onResponder()
          }}
        >
          Responder
        </button>
        <button
          type="button"
          className="msj__opcion"
          onClick={() => {
            navigator.clipboard.writeText(mensaje.contenido).catch(() => onError('No se pudo copiar el mensaje.'))
            onCerrar()
          }}
        >
          Copiar texto
        </button>
      </div>
    </dialog>
  )
}

function Cita({ yo, mensaje }) {
  return (
    <>
      <strong>{mensaje.autor === yo ? 'Tú' : nombreCorto(mensaje.autor)}</strong>
      <span>{mensaje.contenido}</span>
    </>
  )
}

/** Un mensaje; deslizarlo a la derecha lo responde y mantenerlo presionado abre su hoja. Sin `onResponder` (aún no llega al pod, o borrado) queda fijo. */
function Mensaje({ mensaje, mio, onResponder, onMantener, children }) {
  const fila = useRef(null)
  const gesto = useDeslizar(fila, onResponder && (() => onResponder(mensaje)), () => onMantener(mensaje))
  return (
    <div ref={fila} className={`msj__mensaje${mio ? ' es-mio' : ''}${onResponder ? ' con-gestos' : ''}`} data-url={mensaje.url || undefined} {...gesto}>
      {onResponder && (
        <>
          <svg className="msj__flecha" viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 7l-5 5 5 5M4 12h10a6 6 0 0 1 6 6" />
          </svg>
          {/* Lo mismo que los gestos, para teclado y lector de pantalla. */}
          <button type="button" className="msj__responder" onClick={() => onResponder(mensaje)}>
            Responder
          </button>
          <button type="button" className="msj__responder" onClick={() => onMantener(mensaje)}>
            Reaccionar
          </button>
        </>
      )}
      {children}
    </div>
  )
}

function Detalles({ yo, chat, onError }) {
  const [para, setPara] = useState(null) // texto del campo, o null si está cerrado
  const [ocupado, setOcupado] = useState(false)
  const [nota, setNota] = useState(null)

  const hacer = async (fn) => {
    setOcupado(true)
    onError(null)
    try {
      await fn()
    } catch (err) {
      onError(err.message)
    }
    setOcupado(false)
  }
  const agregar = (e) => {
    e.preventDefault()
    void hacer(async () => {
      const { sinBuzon } = await servicio.agregar(chat.raiz, para)
      setPara(null)
      setNota(sinBuzon.length ? `${nombres(sinBuzon)} aún no tiene buzón: verá el chat cuando abra espacio.` : null)
    })
  }

  return (
    <div className="msj__detalles">
      <p>{nombres(chat.participantes)}</p>
      {nota && <p role="status">{nota}</p>}
      {para === null ? (
        <div className="msj__acciones">
          {chat.dueno === yo && <button onClick={() => setPara('')}>Agregar gente</button>}
          <button disabled={ocupado} onClick={() => void hacer(() => servicio.silenciar(chat.raiz, !chat.silenciado))}>
            {chat.silenciado ? 'Reactivar avisos' : 'Silenciar'}
          </button>
        </div>
      ) : (
        <form onSubmit={agregar}>
          <CampoPara valor={para} onValor={setPara} etiqueta="A quién agregar" />
          <div className="msj__acciones">
            <button type="submit" disabled={ocupado || !para.trim()}>
              Agregar
            </button>
            <button type="button" onClick={() => setPara(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
