import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DIA_MS,
  SIN_TITULO,
  claveDia,
  distribuirEnColumnas,
  inicioDelDia,
  minutosDelDia,
  mismoDia,
  sumarDias,
  textoSobre,
} from '../shared/index.js'

export const HORA_PX = 48
const HORAS = Array.from({ length: 24 }, (_, h) => h)
const hora = (fecha) => fecha.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** ¿Va en la franja de "todo el día" en vez de en la rejilla de horas? */
function esDeDia(o) {
  return o.evento.todoElDia || o.fin - o.inicio >= DIA_MS
}

/**
 * Rejilla de horas para uno o varios días (la vista de semana y la de día
 * son la misma con 7 o 1 columnas).
 *
 * Un evento que cruza la medianoche se dibuja como un tramo en cada día. Los
 * de todo el día —y los de 24 horas o más, que en la rejilla no cabrían— van
 * en la franja de arriba.
 */
export default function VistaSemana({ dias, ocurrencias, colorDe, onAbrir, onCrear, onVerDia }) {
  const rejillaRef = useRef(null)
  const [ahora, setAhora] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setAhora(new Date()), 60 * 1000)
    return () => window.clearInterval(timer)
  }, [])

  // Al entrar, la rejilla se abre en la mañana (o una hora antes de ahora),
  // no a medianoche.
  useEffect(() => {
    const h = dias.some((d) => mismoDia(d, new Date())) ? Math.max(0, new Date().getHours() - 1) : 7
    if (rejillaRef.current) rejillaRef.current.scrollTop = h * HORA_PX
  }, [dias.length])

  const { deDia, porColumna } = useMemo(() => {
    const deDia = dias.map(() => [])
    const porColumna = dias.map(() => [])
    dias.forEach((dia, i) => {
      const desde = inicioDelDia(dia)
      const hasta = sumarDias(desde, 1)
      for (const o of ocurrencias) {
        const solapa = o.inicio < hasta && (o.fin > desde || (o.fin.getTime() === o.inicio.getTime() && o.inicio >= desde))
        if (!solapa) continue
        if (esDeDia(o)) {
          deDia[i].push(o)
        } else {
          porColumna[i].push({
            o,
            inicio: o.inicio < desde ? desde : o.inicio,
            fin: o.fin > hasta ? hasta : o.fin,
          })
        }
      }
      porColumna[i] = distribuirEnColumnas(porColumna[i])
    })
    return { deDia, porColumna }
  }, [dias, ocurrencias])

  const crearEn = (dia, event) => {
    if (event.target !== event.currentTarget) return
    const y = event.nativeEvent.offsetY
    // Media hora más cercana hacia abajo: lo que el socio espera al hacer
    // clic en la mitad inferior de una hora.
    const minutos = Math.floor(y / (HORA_PX / 2)) * 30
    const inicio = inicioDelDia(dia)
    inicio.setHours(Math.floor(minutos / 60), minutos % 60)
    onCrear(inicio)
  }

  const plantilla = { gridTemplateColumns: `56px repeat(${dias.length}, minmax(0, 1fr))` }

  return (
    <div className="calendario__semana">
      <div className="calendario__semana-cabecera" style={plantilla}>
        <div />
        {dias.map((dia) => (
          <button key={claveDia(dia)} className="calendario__semana-dia" onClick={() => onVerDia(dia)}>
            <span className="calendario__semana-dia-nombre">{dia.toLocaleDateString('es-CL', { weekday: 'short' })}</span>
            <span className={`calendario__num calendario__num--grande${mismoDia(dia, ahora) ? ' is-hoy' : ''}`}>
              {dia.getDate()}
            </span>
          </button>
        ))}
      </div>

      <div className="calendario__semana-todo-el-dia" style={plantilla}>
        <div className="calendario__semana-etiqueta">todo el día</div>
        {dias.map((dia, i) => (
          <div
            key={claveDia(dia)}
            className="calendario__semana-franja"
            onClick={(e) => {
              if (e.target === e.currentTarget) onCrear(inicioDelDia(dia), { todoElDia: true })
            }}
          >
            {deDia[i].map((o) => (
              <button
                key={o.id}
                className="calendario__chip calendario__chip--dia"
                style={{ background: colorDe(o.evento.calendario), color: textoSobre(colorDe(o.evento.calendario)) }}
                onClick={() => onAbrir(o)}
                title={o.evento.titulo || SIN_TITULO}
              >
                {o.evento.titulo || SIN_TITULO}
              </button>
            ))}
          </div>
        ))}
      </div>

      <div className="calendario__rejilla" ref={rejillaRef}>
        <div className="calendario__rejilla-interior" style={{ ...plantilla, height: 24 * HORA_PX }}>
          <div className="calendario__horas">
            {HORAS.map((h) => (
              <div key={h} className="calendario__hora" style={{ top: h * HORA_PX }}>
                {h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}
              </div>
            ))}
          </div>
          {dias.map((dia, i) => (
            <div key={claveDia(dia)} className="calendario__columna" onClick={(e) => crearEn(dia, e)}>
              {porColumna[i].map(({ o, inicio, fin, columna, columnas }) => {
                const top = (minutosDelDia(inicio) / 60) * HORA_PX
                const minutos = Math.max((fin - inicio) / 60000, 15)
                const alto = Math.max((minutos / 60) * HORA_PX - 2, 16)
                return (
                  <button
                    key={o.id}
                    className={`calendario__bloque${alto < 34 ? ' calendario__bloque--corto' : ''}`}
                    style={{
                      top,
                      height: alto,
                      left: `calc(${(columna / columnas) * 100}% + 2px)`,
                      width: `calc(${100 / columnas}% - 4px)`,
                      background: colorDe(o.evento.calendario),
                      color: textoSobre(colorDe(o.evento.calendario)),
                    }}
                    onClick={() => onAbrir(o)}
                    title={`${o.evento.titulo || SIN_TITULO} · ${hora(o.inicio)}–${hora(o.fin)}`}
                  >
                    <span className="calendario__bloque-titulo">{o.evento.titulo || SIN_TITULO}</span>
                    <span className="calendario__bloque-hora">
                      {hora(o.inicio)}–{hora(o.fin)}
                      {o.evento.lugar ? ` · ${o.evento.lugar}` : ''}
                    </span>
                  </button>
                )
              })}
              {mismoDia(dia, ahora) && (
                <div className="calendario__ahora" style={{ top: (minutosDelDia(ahora) / 60) * HORA_PX }} />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
