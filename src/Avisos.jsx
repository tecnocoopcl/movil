import { useState } from 'react'
import { activarAvisos, desactivarAvisos, estadoAvisos } from './avisos.js'
import iconoCalendario from './iconos/calendario.svg'
import iconoMensajes from './iconos/mensajes.svg'

/** Las apps que avisan, con el mismo `id` que en `avisos.js`. Las siguientes se suman aquí. */
const APPS = [
  {
    id: 'calendario',
    nombre: 'Calendario',
    icono: iconoCalendario,
    texto: 'Antes de cada evento. Al activarlo, la cooperativa puede leer tu calendario, no cambiarlo.',
  },
  {
    id: 'mensajes',
    nombre: 'Mensajes',
    icono: iconoMensajes,
    texto: 'Cuando te escriben. Dice quién fue, no el texto. Los chats silenciados no suenan.',
  },
]

/** Lo que depende del teléfono es igual para todas, y se dice una vez. */
const SIN_AVISOS = {
  bloqueados: 'Las notificaciones de espacio están bloqueadas. Permítelas en los ajustes del teléfono.',
  instalar: 'Para recibir notificaciones, agrega espacio a la pantalla de inicio y ábrelo desde ahí.',
  'no-disponible': 'Este navegador no puede recibir notificaciones.',
}

/** Las notificaciones con la app cerrada, en Cuenta: un interruptor por app. */
export default function Avisos() {
  const [ocupada, setOcupada] = useState(null) // { id, activar }: de a una, comparten la suscripción
  const [error, setError] = useState(null) // { id, texto }
  const impedimento = SIN_AVISOS[estadoAvisos(APPS[0].id)]

  const cambiar = async (id, activar) => {
    setOcupada({ id, activar })
    setError(null)
    try {
      await (activar ? activarAvisos : desactivarAvisos)(id)
    } catch (err) {
      setError({ id, texto: err?.message ?? String(err) })
    } finally {
      setOcupada(null)
    }
  }

  return (
    <section className="movil__avisos" aria-labelledby="avisos-titulo">
      <h2 id="avisos-titulo" className="movil__avisos-titulo">
        Notificaciones
      </h2>
      <p className="movil__avisos-texto">{impedimento ?? 'En este teléfono, aunque la app esté cerrada.'}</p>
      {!impedimento &&
        APPS.map((app) => {
          const cambiando = ocupada?.id === app.id
          const activa = cambiando ? ocupada.activar : estadoAvisos(app.id) === 'activos'
          return (
            <div key={app.id} className="movil__aviso">
              <label>
                <img src={app.icono} alt="" />
                <span>
                  <strong>{app.nombre}</strong>
                  <small id={`aviso-${app.id}`}>{app.texto}</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="movil__switch"
                  checked={activa}
                  disabled={ocupada !== null}
                  aria-label={`Notificaciones de ${app.nombre}`}
                  aria-describedby={`aviso-${app.id}`}
                  aria-busy={cambiando}
                  onChange={(e) => void cambiar(app.id, e.target.checked)}
                />
              </label>
              {error?.id === app.id && (
                <p className="movil__error" role="alert">
                  {error.texto}
                </p>
              )}
            </div>
          )
        })}
    </section>
  )
}
