import { useEffect, useState } from 'react'
import CalendarioMovil from './vendor/calendario/renderer/CalendarioMovil.jsx'
import { olvidarPod } from './host.js'
import NotasMovil from './notas/NotasMovil.jsx'
import { alCerrarse, entrar, restaurar, salir } from './sesion.js'

/** Las apps del celular, en el orden de las pestañas. Las siguientes se suman aquí. */
const APPS = [
  { id: 'calendario', nombre: 'Calendario', Vista: CalendarioMovil },
  { id: 'notas', nombre: 'Notas', Vista: NotasMovil },
]

function nombreDe(webId) {
  try {
    const url = new URL(webId)
    return url.pathname.split('/').filter(Boolean)[0] ?? url.host
  } catch {
    return webId
  }
}

export default function App() {
  const [estado, setEstado] = useState({ cargando: true, webId: null, error: null })
  const [pestana, setPestana] = useState('calendario')

  useEffect(() => {
    restaurar()
      .then((webId) => setEstado({ cargando: false, webId, error: null }))
      .catch((err) => setEstado({ cargando: false, webId: null, error: err?.message ?? String(err) }))
    return alCerrarse(() => {
      olvidarPod()
      setEstado({ cargando: false, webId: null, error: null })
    })
  }, [])

  if (estado.cargando) return <div className="movil__centro">Abriendo espacio…</div>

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

  return (
    <div className="movil">
      <main className="movil__contenido">
        {app ? (
          <app.Vista session={session} />
        ) : (
          <div className="movil__centro movil__cuenta">
            <p className="movil__texto">
              Conectado como <strong>{nombreDe(estado.webId)}</strong>
            </p>
            <p className="movil__webid">{estado.webId}</p>
            <button
              className="movil__boton movil__boton--secundario"
              onClick={async () => {
                await salir()
                olvidarPod()
                setEstado({ cargando: false, webId: null, error: null })
              }}
            >
              Salir
            </button>
          </div>
        )}
      </main>
      <nav className="movil__pestanas">
        {APPS.map((a) => (
          <button key={a.id} className={`movil__pestana${pestana === a.id ? ' is-activa' : ''}`} onClick={() => setPestana(a.id)}>
            {a.nombre}
          </button>
        ))}
        <button className={`movil__pestana${pestana === 'cuenta' ? ' is-activa' : ''}`} onClick={() => setPestana('cuenta')}>
          Cuenta
        </button>
      </nav>
    </div>
  )
}
