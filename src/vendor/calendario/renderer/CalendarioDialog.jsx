import { useEffect, useState } from 'react'
import { COLORES } from '../shared/index.js'

/**
 * Crear, renombrar o borrar un calendario.
 *
 * Borrarlo borra todos sus eventos: un calendario es una carpeta del pod, y
 * sus eventos son lo que hay dentro.
 */
export default function CalendarioDialog({ calendario, guardando, onGuardar, onBorrar, onCerrar }) {
  const [nombre, setNombre] = useState(calendario.nombre ?? '')
  const [color, setColor] = useState(calendario.color ?? COLORES[0])
  const existe = !!calendario.url

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCerrar()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onCerrar])

  return (
    <div className="calendario__velo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <form
        className="calendario__dialogo calendario__dialogo--angosto"
        onSubmit={(e) => {
          e.preventDefault()
          if (nombre.trim()) onGuardar({ nombre: nombre.trim(), color })
        }}
      >
        <h2 className="calendario__dialogo-titulo">{existe ? 'Editar calendario' : 'Nuevo calendario'}</h2>
        <input
          autoFocus
          className="calendario__input calendario__input--ancho"
          placeholder="Nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
        />
        <div className="calendario__colores" role="radiogroup" aria-label="Color">
          {COLORES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === color}
              className={`calendario__color${c === color ? ' is-activo' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              title={c}
            />
          ))}
        </div>
        {existe && (
          <p className="calendario__nota">
            Vive en tu pod como la carpeta <code>{new URL(calendario.url).pathname}</code>. Para compartirlo con otra
            persona, compártela desde Archivos: lo que compartas ahí incluye sus eventos futuros.
          </p>
        )}
        <div className="calendario__acciones">
          {existe && (
            <button
              type="button"
              className="calendario__btn calendario__btn--danger"
              disabled={guardando}
              onClick={() => {
                if (window.confirm(`¿Borrar "${calendario.nombre}" y todos sus eventos? No se puede deshacer.`)) onBorrar()
              }}
            >
              Borrar
            </button>
          )}
          <span className="calendario__espacio" />
          <button type="button" className="calendario__btn" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="calendario__btn calendario__btn--primary" disabled={guardando || !nombre.trim()}>
            {existe ? 'Guardar' : 'Crear'}
          </button>
        </div>
      </form>
    </div>
  )
}
