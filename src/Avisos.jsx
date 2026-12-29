import { useState } from 'react'
import { activarAvisos, desactivarAvisos, estadoAvisos } from './avisos.js'

const TEXTOS = {
  activos: 'Este teléfono avisa de los eventos de tu calendario, a la hora que elijas en cada uno.',
  inactivos:
    'Recibe un aviso antes de cada evento, aunque la app esté cerrada. Para eso, la cooperativa podrá leer tu calendario (no cambiarlo) hasta que los desactives.',
  bloqueados: 'Las notificaciones de espacio están bloqueadas. Permítelas en los ajustes del teléfono.',
  instalar: 'Para recibir avisos, agrega espacio a la pantalla de inicio y ábrelo desde ahí.',
  'no-disponible': 'Este navegador no puede recibir avisos.',
}

/** Los avisos del calendario, en Cuenta. */
export default function Avisos() {
  const [estado, setEstado] = useState(estadoAvisos)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(null)

  const hacer = async (accion) => {
    setOcupado(true)
    setError(null)
    try {
      await accion()
    } catch (err) {
      setError(err?.message ?? String(err))
    } finally {
      setEstado(estadoAvisos())
      setOcupado(false)
    }
  }

  return (
    <section className="movil__avisos" aria-label="Avisos del calendario">
      <h2 className="movil__avisos-titulo">Avisos del calendario</h2>
      <p className="movil__avisos-texto">{TEXTOS[estado]}</p>
      {error && (
        <p className="movil__error" role="alert">
          {error}
        </p>
      )}
      {estado === 'inactivos' && (
        <button className="movil__boton" disabled={ocupado} onClick={() => hacer(activarAvisos)}>
          {ocupado ? 'Activando…' : 'Activar avisos'}
        </button>
      )}
      {estado === 'activos' && (
        <button className="movil__boton movil__boton--neutro" disabled={ocupado} onClick={() => hacer(desactivarAvisos)}>
          {ocupado ? 'Desactivando…' : 'Desactivar avisos'}
        </button>
      )}
    </section>
  )
}
