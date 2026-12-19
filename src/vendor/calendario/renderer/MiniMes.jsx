import { useEffect, useMemo, useState } from 'react'
import { claveDia, cuadriculaDelMes, inicioDelMes, mismoDia, sumarMeses } from '../shared/index.js'

/**
 * Mes pequeño de la barra lateral, para saltar a cualquier fecha. Navega por
 * su cuenta sin mover la vista principal hasta que se elige un día.
 */
export default function MiniMes({ fecha, diasConEventos, onElegir }) {
  const [mes, setMes] = useState(() => inicioDelMes(fecha))

  // Si la vista principal cambia de mes (con "Hoy" o las flechas), el
  // mini-mes la sigue.
  useEffect(() => setMes(inicioDelMes(fecha)), [fecha.getFullYear(), fecha.getMonth()])

  const dias = useMemo(() => cuadriculaDelMes(mes), [mes])
  const hoy = new Date()

  return (
    <div className="calendario__minimes">
      <div className="calendario__minimes-cabecera">
        <span>{mes.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })}</span>
        <span>
          <button className="calendario__icono" onClick={() => setMes(sumarMeses(mes, -1))} title="Mes anterior">
            ‹
          </button>
          <button className="calendario__icono" onClick={() => setMes(sumarMeses(mes, 1))} title="Mes siguiente">
            ›
          </button>
        </span>
      </div>
      <div className="calendario__minimes-cuadricula">
        {dias.slice(0, 7).map((d) => (
          <span key={`n${d.getDay()}`} className="calendario__minimes-nombre">
            {d.toLocaleDateString('es-CL', { weekday: 'narrow' })}
          </span>
        ))}
        {dias.map((d) => {
          const clases = ['calendario__minimes-dia']
          if (d.getMonth() !== mes.getMonth()) clases.push('is-fuera')
          if (mismoDia(d, hoy)) clases.push('is-hoy')
          if (mismoDia(d, fecha)) clases.push('is-elegido')
          if (diasConEventos.has(claveDia(d))) clases.push('con-eventos')
          return (
            <button key={claveDia(d)} className={clases.join(' ')} onClick={() => onElegir(d)}>
              {d.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}
