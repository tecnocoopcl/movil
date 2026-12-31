import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import Avisos from './Avisos.jsx'
import { olvidarAvisos, ponerAlDiaAvisos } from './avisos.js'
import CalendarioMovil from './vendor/calendario/renderer/CalendarioMovil.jsx'
import { olvidarPod } from './host.js'
import NotasMovil from './notas/NotasMovil.jsx'
import iconoCalendario from './iconos/calendario.svg'
import iconoNotas from './iconos/notas.svg'
import { entrar, restaurar, salir } from './sesion.js'
import AudiotecaMovil from './vendor/audioteca/App.jsx'
import { navegar } from './vendor/audioteca/ruta.jsx'
import iconoAudioteca from './iconos/audioteca.svg'
import MusicaMovil from './musica/MusicaMovil.jsx'
import { navegar as navegarMusica } from './vendor/musica/ruta.jsx'
import iconoMusica from './iconos/musica.svg'
import ArchivosMovil from './archivos/ArchivosMovil.jsx'
import { irA as irAArchivos } from './archivos/ruta.js'
import iconoArchivos from './iconos/archivos.svg'
import MensajesMovil from './mensajes/MensajesMovil.jsx'
import { irA as irAMensajes } from './mensajes/ruta.js'
import { escuchar, iniciarMensajes, obtenerSinLeer, olvidarMensajes } from './mensajes/servicio.js'
import iconoMensajes from './iconos/mensajes.svg'
import ContactosMovil from './contactos/ContactosMovil.jsx'
import { irA as irAContactos } from './contactos/ruta.js'
import { olvidarContactos } from './contactos/servicio.js'
import iconoContactos from './iconos/contactos.svg'

/** Las apps del celular, en el orden del inicio. Las siguientes se suman aquí. */
const APPS = [
  { id: 'calendario', nombre: 'Calendario', icono: iconoCalendario, Vista: CalendarioMovil },
  { id: 'mensajes', nombre: 'Mensajes', icono: iconoMensajes, Vista: MensajesMovil },
  { id: 'contactos', nombre: 'Contactos', icono: iconoContactos, Vista: ContactosMovil },
  { id: 'notas', nombre: 'Notas', icono: iconoNotas, Vista: NotasMovil },
  { id: 'archivos', nombre: 'Archivos', icono: iconoArchivos, Vista: ArchivosMovil },
  { id: 'audioteca', nombre: 'Audioteca', icono: iconoAudioteca, Vista: AudiotecaMovil },
  // Sin Vista: queda montada aparte para que siga sonando (ver el final de App).
  { id: 'musica', nombre: 'Música', icono: iconoMusica },
]

/** Las que tienen su propia dirección (`/audioteca/…`, `/musica/…`, `/archivos#…`, `/mensajes#…`, `/contactos#…`). */
const CON_RUTA = ['audioteca', 'musica', 'archivos', 'mensajes', 'contactos']

function appDeLaRuta() {
  const seccion = window.location.pathname.split('/')[1]
  return CON_RUTA.includes(seccion) ? seccion : null
}

function nombreDe(webId) {
  try {
    const url = new URL(webId)
    return url.pathname.split('/').filter(Boolean)[0] ?? url.host
  } catch {
    return webId
  }
}

/**
 * El evento de un aviso que se tocó: `#aviso/<día>/<calendario>/<evento>.json`.
 * Va en el hash, que no viaja a ningún servidor.
 */
function avisoTocado(hash) {
  const m = /^#aviso\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(hash)
  return m && { dia: m[1], evento: m[2] }
}

/** El chat de un aviso que se tocó: `mensajes#c=<raíz>`. Con la app cerrada, esa es la dirección que se abre. */
function chatTocado(aviso) {
  const m = /^mensajes#c=(.+)$/.exec(aviso)
  return m && decodeURIComponent(m[1])
}

/** Los mensajes sin leer, sobre el ícono. */
function Cuenta({ n }) {
  return n > 0 && <span className="movil__sin-leer">{n > 99 ? '99+' : n}</span>
}

export default function App() {
  const [estado, setEstado] = useState({ cargando: true, webId: null, error: null })
  const [aviso, setAviso] = useState(() => avisoTocado(window.location.hash))
  const [pestana, setPestana] = useState(() => {
    if (aviso) return 'calendario'
    return appDeLaRuta() ?? 'inicio'
  })
  // Desde que se abre Música, sigue montada hasta cerrar la sesión.
  const [musicaAbierta, setMusicaAbierta] = useState(false)
  if (pestana === 'musica' && !musicaAbierta) setMusicaAbierta(true)

  useEffect(() => {
    const abrir = (hash) => {
      const chat = chatTocado(hash)
      if (chat) {
        irAMensajes({ vista: 'chat', raiz: chat })
        setPestana('mensajes')
        return
      }
      const tocado = avisoTocado(hash)
      if (!tocado) return
      setAviso(tocado)
      // Desde una app con dirección propia, también hay que salir de ella.
      if (appDeLaRuta()) window.history.pushState({}, '', '/')
      setPestana('calendario')
    }
    // Con la app ya abierta, el service worker lo manda por mensaje.
    const alRecibir = (e) => typeof e.data?.aviso === 'string' && abrir(e.data.aviso)
    navigator.serviceWorker?.addEventListener('message', alRecibir)
    return () => navigator.serviceWorker?.removeEventListener('message', alRecibir)
  }, [])

  // Abierto el evento, se olvida: volver al calendario no lo abre de nuevo.
  const alAbrirAviso = useCallback(() => {
    setAviso(null)
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname)
  }, [])

  useEffect(() => {
    // Si falla, los avisos siguen con lo registrado antes.
    if (estado.webId) ponerAlDiaAvisos().catch((err) => console.warn(`Avisos: ${err.message}`))
  }, [estado.webId])

  // Los mensajes se reciben con cualquier app a la vista.
  const sinLeer = useSyncExternalStore(escuchar, obtenerSinLeer)

  // Desde Archivos: la nota se abre en Notas, no en una vista previa.
  const [nota, setNota] = useState(null)
  function abrirNota(ruta) {
    window.history.pushState({}, '', '/')
    setNota(ruta)
    setPestana('notas')
  }

  function abrirPestana(id) {
    setNota(null)
    // Ya en la audioteca, su router es quien vuelve a la portada: cambiar solo
    // la dirección dejaría en pantalla la vista anterior.
    if (id === 'audioteca' && pestana === 'audioteca') {
      navegar('/')
      return
    }
    // Música sigue montada: siempre es su router quien la lleva a la portada.
    if (id === 'musica') {
      navegarMusica('/')
      setPestana('musica')
      return
    }
    // Lo mismo Archivos: tocar su ícono vuelve a la raíz del pod.
    if (id === 'archivos') {
      irAArchivos({ seccion: 'pod' })
      setPestana('archivos')
      return
    }
    if (id === 'mensajes') {
      irAMensajes({ vista: 'lista' })
      setPestana('mensajes')
      return
    }
    if (id === 'contactos') {
      irAContactos({ vista: 'lista' })
      setPestana('contactos')
      return
    }
    if (id === 'audioteca' || appDeLaRuta()) {
      window.history.pushState({}, '', id === 'audioteca' ? '/audioteca' : '/')
    }
    setPestana(id)
  }

  useEffect(() => {
    restaurar()
      .then((webId) => {
        // Antes de dibujar: si se abre directo en Mensajes, la vista ya necesita la cuenta.
        if (webId) iniciarMensajes(webId)
        setEstado({ cargando: false, webId, error: null })
      })
      .catch((err) =>
        setEstado({
          cargando: false,
          webId: null,
          error: err?.message ?? String(err),
          guardada: err?.sesionGuardada,
        }),
      )
  }, [])

  useEffect(() => {
    function sincronizarPestana() {
      setPestana(appDeLaRuta() ?? 'inicio')
    }

    window.addEventListener('popstate', sincronizarPestana)
    return () => window.removeEventListener('popstate', sincronizarPestana)
  }, [])

  if (estado.cargando) return <div className="movil__centro">Abriendo espacio…</div>

  // Falló la red al recuperar la sesión: sigue guardada, no hay que entrar de nuevo.
  if (!estado.webId && estado.guardada) {
    return (
      <div className="movil__centro movil__entrar">
        <h1 className="movil__marca">espacio</h1>
        <p className="movil__texto">No se pudo conectar con tu pod. Tu sesión sigue guardada.</p>
        <button className="movil__boton" onClick={() => window.location.reload()}>
          Reintentar
        </button>
      </div>
    )
  }

  if (!estado.webId) {
    return (
      <div className="movil__centro movil__entrar">
        <h1 className="movil__marca">espacio</h1>
        <p className="movil__texto">Tu calendario y tus notas, en el pod de la cooperativa.</p>
        {estado.error && <p className="movil__error">{estado.error}</p>}
        <button
          className="movil__boton"
          onClick={() =>
            entrar().catch((err) => setEstado((e) => ({ ...e, error: err?.message ?? String(err) })))
          }
        >
          Entrar con tu cuenta
        </button>
      </div>
    )
  }

  const session = { webId: estado.webId }
  const app = APPS.find((a) => a.id === pestana)

  const enInicio = pestana === 'inicio'

  // Un solo árbol para el inicio y las apps: Música no cambia de lugar en él,
  // y por eso no se desmonta (ni se corta) al pasar de una a otra.
  return (
    <div className={`movil${enInicio ? ' movil--inicio' : ''}`}>
      {enInicio && (
        <div>
          <header className="movil__inicio-cabecera">
            <h1 className="movil__marca">espacio</h1>
            <button className="movil__cuenta-btn" onClick={() => setPestana('cuenta')} aria-label="Cuenta">
              {nombreDe(estado.webId).slice(0, 1).toUpperCase()}
            </button>
          </header>
          <ul className="movil__apps">
            {APPS.map((a) => (
              <li key={a.id}>
                <button className="movil__app" onClick={() => abrirPestana(a.id)}>
                  <span className="movil__app-marco">
                    <img src={a.icono} alt="" className="movil__app-icono" />
                    {a.id === 'mensajes' && <Cuenta n={sinLeer} />}
                  </span>
                  <span>{a.nombre}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!enInicio && pestana !== 'musica' && (
        <main className="movil__contenido">
          {app ? (
            <app.Vista session={session} aviso={aviso} onAviso={alAbrirAviso} nota={nota} onNota={abrirNota} />
          ) : (
            <div className="movil__centro movil__cuenta">
              <p className="movil__texto">
                Conectado como <strong>{nombreDe(estado.webId)}</strong>
              </p>
              <p className="movil__webid">{estado.webId}</p>
              <Avisos />
              <button
                className="movil__boton movil__boton--secundario"
                onClick={async () => {
                  await olvidarAvisos()
                  await olvidarMensajes()
                  olvidarContactos(estado.webId)
                  await salir()
                  olvidarPod()
                  setPestana('inicio')
                  setMusicaAbierta(false)
                  setEstado({ cargando: false, webId: null, error: null })
                }}
              >
                Salir
              </button>
            </div>
          )}
        </main>
      )}
      {musicaAbierta && (
        <main className="movil__musica" hidden={pestana !== 'musica'}>
          <MusicaMovil session={session} />
        </main>
      )}
      {!enInicio && (
        <nav className="movil__dock" aria-label="Apps">
          <button className="movil__dock-btn" onClick={() => abrirPestana('inicio')} aria-label="Inicio">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden fill="currentColor">
              <rect x="3" y="3" width="7" height="7" rx="2" />
              <rect x="14" y="3" width="7" height="7" rx="2" />
              <rect x="3" y="14" width="7" height="7" rx="2" />
              <rect x="14" y="14" width="7" height="7" rx="2" />
            </svg>
          </button>
          <span className="movil__dock-separador" />
          {APPS.map((a) => (
            <button
              key={a.id}
              className={`movil__dock-btn${pestana === a.id ? ' is-activa' : ''}`}
              onClick={() => abrirPestana(a.id)}
              aria-label={a.id === 'mensajes' && sinLeer ? `Mensajes, ${sinLeer} sin leer` : a.nombre}
              aria-current={pestana === a.id ? 'page' : undefined}
            >
              <img src={a.icono} alt="" />
              {a.id === 'mensajes' && <Cuenta n={sinLeer} />}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}
