import { useEffect, useMemo, useState } from 'react'
import {
  avisoPorDefecto,
  claveDia,
  claveHora,
  describirRepeticion,
  desdeClave,
  diferenciaEnDias,
  isoLocal,
  opcionesDeAviso,
  rangoDelEvento,
  sumarDias,
  validarEvento,
} from '../shared/index.js'

/** Del evento (formato del pod) a los campos del formulario. */
function aCampos(evento) {
  const { inicio, fin } = rangoDelEvento(evento)
  const finMostrado = evento.todoElDia ? sumarDias(fin, -1) : fin
  const r = evento.repeticion
  return {
    titulo: evento.titulo ?? '',
    todoElDia: !!evento.todoElDia,
    diaInicio: claveDia(inicio),
    horaInicio: evento.todoElDia ? '09:00' : claveHora(inicio),
    diaFin: claveDia(finMostrado),
    horaFin: evento.todoElDia ? '10:00' : claveHora(finMostrado),
    calendario: evento.calendario,
    lugar: evento.lugar ?? '',
    descripcion: evento.descripcion ?? '',
    aviso: evento.aviso ?? null,
    frecuencia: r?.frecuencia ?? '',
    intervalo: r?.intervalo ?? 1,
    termina: r?.veces ? 'veces' : r?.hasta ? 'hasta' : 'nunca',
    veces: r?.veces ?? 10,
    hasta: r?.hasta ?? claveDia(sumarDias(inicio, 90)),
  }
}

/** De los campos al evento. Conserva url, etag y excepciones del original. */
function aEvento(campos, original) {
  const repeticion = campos.frecuencia
    ? {
        frecuencia: campos.frecuencia,
        intervalo: Math.max(1, Number.parseInt(campos.intervalo, 10) || 1),
        ...(campos.termina === 'veces' ? { veces: Math.max(1, Number.parseInt(campos.veces, 10) || 1) } : {}),
        ...(campos.termina === 'hasta' ? { hasta: campos.hasta } : {}),
      }
    : null
  return {
    ...original,
    titulo: campos.titulo.trim(),
    todoElDia: campos.todoElDia,
    inicio: campos.todoElDia ? campos.diaInicio : isoLocal(desdeClave(campos.diaInicio, campos.horaInicio)),
    fin: campos.todoElDia ? campos.diaFin : isoLocal(desdeClave(campos.diaFin, campos.horaFin)),
    calendario: campos.calendario,
    lugar: campos.lugar.trim(),
    descripcion: campos.descripcion.trim(),
    repeticion,
    aviso: campos.aviso,
  }
}

/**
 * Crear o editar un evento.
 *
 * Si es una ocurrencia de una serie, al guardar o borrar se pregunta a qué
 * alcanza el cambio, como en cualquier calendario: solo este evento, todos
 * (o, al borrar, este y los siguientes).
 */
export default function EventoDialog({ borrador, esSerie, calendarios, guardando, onGuardar, onBorrar, onCerrar }) {
  const [campos, setCampos] = useState(() => aCampos(borrador))
  const [pregunta, setPregunta] = useState(null) // 'guardar' | 'borrar'
  const [error, setError] = useState(null)
  const existe = !!borrador.url

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (pregunta) setPregunta(null)
        else onCerrar()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [pregunta, onCerrar])

  const cambiar = (parcial) => setCampos((c) => ({ ...c, ...parcial }))

  // Las opciones de aviso son otras: el que había no significa lo mismo.
  const cambiarTodoElDia = (todoElDia) =>
    cambiar({ todoElDia, aviso: campos.aviso === null ? null : avisoPorDefecto(todoElDia) })

  /**
   * Mover el inicio arrastra el fin con él, conservando la duración: es lo
   * que se espera al pasar una reunión de las 10 a las 11. Sin esto, cambiar
   * la fecha de inicio a un día posterior dejaría el evento terminando antes
   * de empezar.
   */
  const moverInicio = (dia, hora) => {
    setCampos((c) => {
      const antes = desdeClave(c.diaInicio, c.horaInicio)
      const despues = desdeClave(dia, hora)
      if (c.todoElDia) {
        const fin = sumarDias(desdeClave(c.diaFin), diferenciaEnDias(antes, despues))
        return { ...c, diaInicio: dia, diaFin: claveDia(fin) }
      }
      const fin = new Date(desdeClave(c.diaFin, c.horaFin).getTime() + (despues - antes))
      return { ...c, diaInicio: dia, horaInicio: hora, diaFin: claveDia(fin), horaFin: claveHora(fin) }
    })
  }

  const evento = useMemo(() => aEvento(campos, borrador), [campos, borrador])
  const inicioMostrado = desdeClave(campos.diaInicio, campos.horaInicio)

  const guardar = (alcance) => {
    const check = validarEvento(evento)
    if (!check.ok) {
      setError(check.reason)
      setPregunta(null)
      return
    }
    setError(null)
    if (esSerie && !alcance) {
      setPregunta('guardar')
      return
    }
    onGuardar(evento, alcance ?? 'serie')
  }

  const borrar = (alcance) => {
    if (esSerie && !alcance) {
      setPregunta('borrar')
      return
    }
    if (!esSerie && !window.confirm(`¿Borrar "${borrador.titulo || 'este evento'}"?`)) return
    onBorrar(alcance ?? 'serie')
  }

  return (
    <div className="calendario__velo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <form
        className="calendario__dialogo"
        onSubmit={(e) => {
          e.preventDefault()
          guardar()
        }}
      >
        <input
          autoFocus
          className="calendario__titulo-input"
          placeholder="Añade un título"
          value={campos.titulo}
          onChange={(e) => cambiar({ titulo: e.target.value })}
        />

        <div className="calendario__fila">
          <input
            type="date"
            className="calendario__input"
            value={campos.diaInicio}
            onChange={(e) => e.target.value && moverInicio(e.target.value, campos.horaInicio)}
            aria-label="Día de inicio"
          />
          {!campos.todoElDia && (
            <input
              type="time"
              step={300}
              className="calendario__input"
              value={campos.horaInicio}
              onChange={(e) => e.target.value && moverInicio(campos.diaInicio, e.target.value)}
              aria-label="Hora de inicio"
            />
          )}
          <span className="calendario__guion">–</span>
          {!campos.todoElDia && (
            <input
              type="time"
              step={300}
              className="calendario__input"
              value={campos.horaFin}
              onChange={(e) => e.target.value && cambiar({ horaFin: e.target.value })}
              aria-label="Hora de término"
            />
          )}
          <input
            type="date"
            className="calendario__input"
            value={campos.diaFin}
            onChange={(e) => e.target.value && cambiar({ diaFin: e.target.value })}
            aria-label="Día de término"
          />
        </div>

        <label className="calendario__check">
          <input type="checkbox" checked={campos.todoElDia} onChange={(e) => cambiarTodoElDia(e.target.checked)} />
          Todo el día
        </label>

        <div className="calendario__fila">
          <select
            className="calendario__input"
            value={campos.frecuencia}
            onChange={(e) => cambiar({ frecuencia: e.target.value })}
            aria-label="Repetición"
          >
            <option value="">No se repite</option>
            <option value="DAILY">Cada día</option>
            <option value="WEEKLY">Cada semana</option>
            <option value="MONTHLY">Cada mes</option>
            <option value="YEARLY">Cada año</option>
          </select>
          {campos.frecuencia && (
            <>
              <span>cada</span>
              <input
                type="number"
                min={1}
                max={999}
                className="calendario__input calendario__input--corto"
                value={campos.intervalo}
                onChange={(e) => cambiar({ intervalo: e.target.value })}
                aria-label="Intervalo"
              />
              <select
                className="calendario__input"
                value={campos.termina}
                onChange={(e) => cambiar({ termina: e.target.value })}
                aria-label="Termina"
              >
                <option value="nunca">sin fin</option>
                <option value="veces">tras…</option>
                <option value="hasta">hasta el…</option>
              </select>
              {campos.termina === 'veces' && (
                <>
                  <input
                    type="number"
                    min={1}
                    className="calendario__input calendario__input--corto"
                    value={campos.veces}
                    onChange={(e) => cambiar({ veces: e.target.value })}
                    aria-label="Número de veces"
                  />
                  <span>veces</span>
                </>
              )}
              {campos.termina === 'hasta' && (
                <input
                  type="date"
                  className="calendario__input"
                  value={campos.hasta}
                  onChange={(e) => e.target.value && cambiar({ hasta: e.target.value })}
                  aria-label="Último día"
                />
              )}
            </>
          )}
        </div>
        {campos.frecuencia && (
          <div className="calendario__nota">{describirRepeticion(evento.repeticion, inicioMostrado)}</div>
        )}

        <div className="calendario__fila">
          <select
            className="calendario__input calendario__input--ancho"
            value={campos.aviso ?? ''}
            onChange={(e) => cambiar({ aviso: e.target.value === '' ? null : Number(e.target.value) })}
            aria-label="Aviso en el celular"
          >
            <option value="">Sin aviso en el celular</option>
            {opcionesDeAviso(campos.todoElDia, borrador.todoElDia === campos.todoElDia ? borrador.aviso : null).map((o) => (
              <option key={o.minutos} value={o.minutos}>
                Avisar: {o.texto.toLowerCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="calendario__fila">
          <span
            className="calendario__punto"
            style={{ background: calendarios.find((c) => c.url === campos.calendario)?.color }}
          />
          <select
            className="calendario__input calendario__input--ancho"
            value={campos.calendario}
            onChange={(e) => cambiar({ calendario: e.target.value })}
            aria-label="Calendario"
          >
            {calendarios.map((c) => (
              <option key={c.url} value={c.url}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>

        <input
          className="calendario__input calendario__input--ancho"
          placeholder="Lugar"
          value={campos.lugar}
          onChange={(e) => cambiar({ lugar: e.target.value })}
        />
        <textarea
          className="calendario__input calendario__input--ancho calendario__descripcion"
          placeholder="Descripción"
          value={campos.descripcion}
          onChange={(e) => cambiar({ descripcion: e.target.value })}
        />

        {error && <div className="calendario__aviso">{error}</div>}

        {pregunta ? (
          <div className="calendario__pregunta">
            <span>{pregunta === 'guardar' ? '¿Qué eventos cambian?' : '¿Qué eventos se borran?'}</span>
            <div className="calendario__acciones">
              <button type="button" className="calendario__btn" onClick={() => setPregunta(null)}>
                Cancelar
              </button>
              {pregunta === 'guardar' ? (
                <>
                  <button type="button" className="calendario__btn" onClick={() => guardar('esta')} disabled={guardando}>
                    Solo este
                  </button>
                  <button
                    type="button"
                    className="calendario__btn calendario__btn--primary"
                    onClick={() => guardar('serie')}
                    disabled={guardando}
                  >
                    Todos
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="calendario__btn calendario__btn--danger" onClick={() => borrar('esta')} disabled={guardando}>
                    Solo este
                  </button>
                  <button type="button" className="calendario__btn calendario__btn--danger" onClick={() => borrar('siguientes')} disabled={guardando}>
                    Este y los siguientes
                  </button>
                  <button type="button" className="calendario__btn calendario__btn--danger" onClick={() => borrar('serie')} disabled={guardando}>
                    Todos
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="calendario__acciones">
            {existe && (
              <button type="button" className="calendario__btn calendario__btn--danger" onClick={() => borrar()} disabled={guardando}>
                Borrar
              </button>
            )}
            <span className="calendario__espacio" />
            <button type="button" className="calendario__btn" onClick={onCerrar}>
              Cancelar
            </button>
            <button type="submit" className="calendario__btn calendario__btn--primary" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        )}
      </form>
    </div>
  )
}
