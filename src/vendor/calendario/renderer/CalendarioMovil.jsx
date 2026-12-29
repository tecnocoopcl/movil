import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  claveDia,
  desdeClave,
  diasDeLaSemana,
  eventoNuevo,
  fechasDeOcurrencia,
  inicioDelDia,
  mismoDia,
  ocurrenciasEnRango,
  porDia,
  sumarDias,
  sumarMeses,
  textoSobre,
} from '../shared/index.js'
import { pasosParaBorrar, pasosParaGuardar } from './acciones.js'
import CalendarioDialog from './CalendarioDialog.jsx'
import EventoDialog from './EventoDialog.jsx'
import MiniMes from './MiniMes.jsx'
import VistaSemana from './VistaSemana.jsx'
import './calendario.css'
import './movil.css'

const host = () => window.__espacioHost

/**
 * El calendario en el celular.
 *
 * Mismos datos y mismo servicio que en escritorio (`Aplicaciones/calendario/`,
 * ver ADR-010 y ADR-017); cambia la forma: en vez de mes y semana en pantalla
 * ancha, una tira con la semana, el mes desplegable y las horas del día
 * elegido, con la misma rejilla que la vista de día de escritorio. Editar usa los mismos diálogos, a pantalla completa.
 *
 * `aviso` es el evento de una notificación que se tocó, `{ dia, evento }`: se
 * va a ese día y se abre.
 */
export default function CalendarioMovil({ session, aviso, onAviso }) {
  const [datos, setDatos] = useState({ calendarios: [], eventos: [] })
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const [fecha, setFecha] = useState(() => inicioDelDia(new Date()))
  const [mesAbierto, setMesAbierto] = useState(false)
  const [listaAbierta, setListaAbierta] = useState(false)
  const [ocultos, setOcultos] = useState(() => new Set())
  const [editando, setEditando] = useState(null) // { borrador, serie?, ocurrencia? }
  const [editandoCalendario, setEditandoCalendario] = useState(null)

  /**
   * Preferencias del socio en `Aplicaciones/calendario/config.json`. Aquí
   * solo se usan los calendarios ocultos; la vista elegida es la del
   * escritorio y se devuelve tal como estaba al guardar.
   */
  const vistaGuardada = useRef(undefined)
  const [configLeida, setConfigLeida] = useState(false)
  useEffect(() => {
    setConfigLeida(false)
    if (!session) return
    let cancelado = false
    void host()
      .calendario.config()
      .then((result) => {
        if (cancelado) return
        if (result.ok) {
          vistaGuardada.current = result.value?.vista
          if (Array.isArray(result.value?.ocultos)) setOcultos(new Set(result.value.ocultos))
        }
        setConfigLeida(true)
      })
    return () => {
      cancelado = true
    }
  }, [session?.webId])
  useEffect(() => {
    if (configLeida) void host().calendario.guardarConfig({ vista: vistaGuardada.current, ocultos: [...ocultos] })
  }, [configLeida, ocultos])

  const cargar = useCallback(async () => {
    const result = await host().calendario.cargar()
    setCargando(false)
    if (!result.ok) {
      setError(result.error?.message ?? 'No se pudo leer tu calendario.')
      return
    }
    setDatos({ calendarios: result.value.calendarios, eventos: result.value.eventos })
    const n = result.value.ilegibles.length
    if (n > 0) setError(`${n === 1 ? 'Un evento no se pudo' : `${n} eventos no se pudieron`} leer y no se muestra${n === 1 ? '' : 'n'}.`)
  }, [])

  useEffect(() => {
    if (!session) return
    setCargando(true)
    setError(null)
    void cargar()
  }, [session?.webId, cargar])

  // Volver a la app relee el pod: otro dispositivo pudo haber cambiado algo.
  useEffect(() => {
    if (!session) return
    const alVolver = () => {
      if (document.visibilityState === 'visible') void cargar()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [session, cargar])

  const colores = useMemo(() => new Map(datos.calendarios.map((c) => [c.url, c.color])), [datos.calendarios])
  const colorDe = useCallback((url) => colores.get(url) ?? 'var(--esp-accent)', [colores])

  const visibles = useMemo(
    () => datos.eventos.filter((e) => !ocultos.has(e.calendario) && colores.has(e.calendario)),
    [datos.eventos, ocultos, colores],
  )

  const semana = useMemo(() => diasDeLaSemana(fecha), [fecha])

  const dia = useMemo(() => [fecha], [fecha])
  const delDia = useMemo(() => ocurrenciasEnRango(visibles, fecha, sumarDias(fecha, 1)), [visibles, fecha])

  const diasConEventos = useMemo(() => {
    const desde = sumarMeses(fecha, -2)
    return new Set(porDia(ocurrenciasEnRango(visibles, desde, sumarMeses(fecha, 3))).keys())
  }, [visibles, fecha])

  const elegir = useCallback((dia) => {
    setFecha(inicioDelDia(dia))
  }, [])

  const calendarioPorDefecto = datos.calendarios.find((c) => !ocultos.has(c.url)) ?? datos.calendarios[0]

  /** "+": la próxima hora en punto de hoy, o las 9:00 del día elegido. */
  const crear = useCallback(() => {
    if (!calendarioPorDefecto) return
    const ahora = new Date()
    const inicio = new Date(fecha)
    if (mismoDia(fecha, ahora)) inicio.setHours(ahora.getHours() + 1, 0, 0, 0)
    else inicio.setHours(9, 0, 0, 0)
    setEditando({ borrador: eventoNuevo(calendarioPorDefecto.url, inicio) })
  }, [fecha, calendarioPorDefecto])

  /** Tocar una hora vacía de la rejilla crea un evento ahí. */
  const crearEn = useCallback(
    (inicio, opciones) => {
      if (calendarioPorDefecto) setEditando({ borrador: eventoNuevo(calendarioPorDefecto.url, inicio, opciones) })
    },
    [calendarioPorDefecto],
  )

  const abrir = useCallback((ocurrencia) => {
    const serie = ocurrencia.evento
    if (!serie.repeticion) {
      setEditando({ borrador: serie })
      return
    }
    setEditando({
      borrador: { ...serie, ...fechasDeOcurrencia(serie, ocurrencia.inicio, ocurrencia.fin) },
      serie,
      ocurrencia,
    })
  }, [])

  useEffect(() => {
    if (!aviso || cargando) return
    const dia = desdeClave(aviso.dia)
    setFecha(dia)
    const evento = datos.eventos.find((e) => e.url.endsWith(`/data/${aviso.evento}`))
    const ocurrencia = evento && ocurrenciasEnRango([evento], dia, sumarDias(dia, 1)).find((o) => o.clave === aviso.dia)
    if (ocurrencia) abrir(ocurrencia)
    onAviso()
  }, [aviso, cargando, datos.eventos, abrir, onAviso])

  /** Ejecuta escrituras en orden y recarga; un conflicto también recarga. */
  const escribir = useCallback(
    async (pasos) => {
      setGuardando(true)
      setError(null)
      try {
        for (const paso of pasos) {
          const result = await paso()
          if (!result.ok) {
            setError(result.error?.message ?? 'No se pudo guardar.')
            return false
          }
        }
        return true
      } finally {
        setGuardando(false)
        await cargar()
      }
    },
    [cargar],
  )

  const guardarEvento = useCallback(
    async (evento, alcance) => {
      if (await escribir(pasosParaGuardar(host().calendario, editando, evento, alcance))) setEditando(null)
    },
    [editando, escribir],
  )

  const borrarEvento = useCallback(
    async (alcance) => {
      if (await escribir(pasosParaBorrar(host().calendario, editando, alcance))) setEditando(null)
    },
    [editando, escribir],
  )

  const guardarCalendario = useCallback(
    async (valores) => {
      const cal = host().calendario
      const url = editandoCalendario?.url
      const ok = await escribir([() => (url ? cal.actualizarCalendario(url, valores) : cal.crearCalendario(valores))])
      if (ok) setEditandoCalendario(null)
    },
    [editandoCalendario, escribir],
  )

  const borrarCalendario = useCallback(async () => {
    const url = editandoCalendario?.url
    if (!url) return
    if (await escribir([() => host().calendario.borrarCalendario(url)])) setEditandoCalendario(null)
  }, [editandoCalendario, escribir])

  const alternar = (url) =>
    setOcultos((actual) => {
      const nuevo = new Set(actual)
      if (nuevo.has(url)) nuevo.delete(url)
      else nuevo.add(url)
      return nuevo
    })

  // Deslizar la tira de la semana cambia de semana.
  const toqueRef = useRef(null)
  const alTocar = (e) => {
    toqueRef.current = e.touches[0].clientX
  }
  const alSoltar = (e) => {
    if (toqueRef.current == null) return
    const dx = e.changedTouches[0].clientX - toqueRef.current
    toqueRef.current = null
    if (Math.abs(dx) > 50) elegir(sumarDias(fecha, dx < 0 ? 7 : -7))
  }

  const hoy = inicioDelDia(new Date())

  return (
    <div className="calendario calendario-movil">
      <header className="cmovil__cabecera">
        <button
          className="cmovil__mes"
          onClick={() => setMesAbierto((v) => !v)}
          aria-expanded={mesAbierto}
        >
          {fecha.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })}
          <span aria-hidden className="cmovil__flecha">{mesAbierto ? '▴' : '▾'}</span>
        </button>
        {guardando && <span className="cmovil__estado">Guardando…</span>}
        <span className="cmovil__espacio" />
        <button className="cmovil__btn" onClick={() => elegir(new Date())}>
          Hoy
        </button>
        <button className="cmovil__btn" onClick={() => setListaAbierta(true)} aria-label="Calendarios">
          ☰
        </button>
      </header>

      {mesAbierto ? (
        <div className="cmovil__minimes">
          <MiniMes
            fecha={fecha}
            diasConEventos={diasConEventos}
            onElegir={(d) => {
              elegir(d)
              setMesAbierto(false)
            }}
          />
        </div>
      ) : (
        <div className="cmovil__semana" onTouchStart={alTocar} onTouchEnd={alSoltar}>
          {semana.map((d) => {
            const clases = ['cmovil__dia']
            if (mismoDia(d, fecha)) clases.push('is-elegido')
            if (mismoDia(d, hoy)) clases.push('is-hoy')
            return (
              <button
                key={claveDia(d)}
                className={clases.join(' ')}
                onClick={() => elegir(d)}
                aria-label={d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}
                aria-pressed={mismoDia(d, fecha)}
              >
                <span className="cmovil__dia-nombre">{d.toLocaleDateString('es-CL', { weekday: 'narrow' })}</span>
                <span className="cmovil__dia-numero">{d.getDate()}</span>
                <span className={`cmovil__dia-punto${diasConEventos.has(claveDia(d)) ? ' con-eventos' : ''}`} />
              </button>
            )
          })}
        </div>
      )}

      {error && (
        <div className="calendario__aviso cmovil__aviso">
          {error}
          <button className="calendario__icono" onClick={() => setError(null)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}

      <h2 className="cmovil__fecha">
        {`${fecha.toLocaleDateString('es-CL', { weekday: 'long' })}, ${fecha.getDate()} ${fecha.toLocaleDateString('es-CL', { month: 'short' }).replace('.', '')} ${fecha.getFullYear()}`}
      </h2>

      {cargando && datos.calendarios.length === 0 ? (
        <div className="calendario__vacio">Cargando tu calendario…</div>
      ) : (
        <VistaSemana
          dias={dia}
          ocurrencias={delDia}
          colorDe={colorDe}
          onAbrir={abrir}
          onCrear={crearEn}
          onVerDia={elegir}
        />
      )}

      <button
        className="cmovil__crear"
        onClick={crear}
        disabled={!calendarioPorDefecto}
        aria-label="Crear evento"
        style={calendarioPorDefecto ? { background: calendarioPorDefecto.color, color: textoSobre(calendarioPorDefecto.color) } : undefined}
      >
        +
      </button>

      {listaAbierta && (
        <div className="calendario__velo" onMouseDown={(e) => e.target === e.currentTarget && setListaAbierta(false)}>
          <div className="calendario__dialogo cmovil__lista" role="dialog" aria-label="Mis calendarios">
            <div className="cmovil__lista-cabecera">
              <h2 className="calendario__dialogo-titulo">Mis calendarios</h2>
              <button className="cmovil__btn" onClick={() => setListaAbierta(false)}>
                Listo
              </button>
            </div>
            <ul className="cmovil__calendarios">
              {datos.calendarios.map((c) => (
                <li key={c.url} className="cmovil__calendario">
                  <label>
                    <input
                      type="checkbox"
                      checked={!ocultos.has(c.url)}
                      onChange={() => alternar(c.url)}
                      style={{ accentColor: c.color }}
                    />
                    <span>{c.nombre}</span>
                  </label>
                  <button className="cmovil__btn" onClick={() => setEditandoCalendario(c)} aria-label={`Editar ${c.nombre}`}>
                    ⋯
                  </button>
                </li>
              ))}
            </ul>
            <button className="cmovil__btn cmovil__btn--ancho" onClick={() => setEditandoCalendario({ nombre: '', color: undefined })}>
              + Nuevo calendario
            </button>
          </div>
        </div>
      )}

      {editando && (
        <EventoDialog
          key={editando.borrador.url ?? 'nuevo'}
          borrador={editando.borrador}
          esSerie={!!editando.serie}
          calendarios={datos.calendarios}
          guardando={guardando}
          onGuardar={guardarEvento}
          onBorrar={borrarEvento}
          onCerrar={() => setEditando(null)}
        />
      )}

      {editandoCalendario && (
        <CalendarioDialog
          calendario={editandoCalendario}
          guardando={guardando}
          onGuardar={guardarCalendario}
          onBorrar={borrarCalendario}
          onCerrar={() => setEditandoCalendario(null)}
        />
      )}
    </div>
  )
}
