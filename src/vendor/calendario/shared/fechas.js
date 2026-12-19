/**
 * Aritmética de fechas del calendario, siempre en hora LOCAL.
 *
 * Sin dependencias: todo lo que decide en qué casilla cae un evento pasa por
 * aquí y tiene que poder probarse solo. Se opera con `setDate`/`setMonth` y
 * no sumando milisegundos, porque un día no siempre dura 24 horas: sumar
 * 86 400 000 ms a la medianoche anterior a un cambio de horario deja el
 * resultado a las 23:00 del día equivocado.
 */

export const DIA_MS = 24 * 60 * 60 * 1000

/** La semana empieza en lunes, como en el calendario chileno. */
export const PRIMER_DIA_SEMANA = 1

export function inicioDelDia(fecha) {
  const d = new Date(fecha)
  d.setHours(0, 0, 0, 0)
  return d
}

export function sumarDias(fecha, dias) {
  const d = new Date(fecha)
  d.setDate(d.getDate() + dias)
  return d
}

/**
 * Suma meses conservando el día del mes; si ese día no existe en el mes de
 * destino (31 de febrero), se queda en el último día de ese mes. Es lo que
 * espera quien navega de mes en mes, no lo que hace `setMonth` a secas, que
 * saltaría a marzo.
 */
export function sumarMeses(fecha, meses) {
  const d = new Date(fecha)
  const dia = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + meses)
  d.setDate(Math.min(dia, diasDelMes(d.getFullYear(), d.getMonth())))
  return d
}

export function diasDelMes(anio, mes) {
  return new Date(anio, mes + 1, 0).getDate()
}

export function inicioDeSemana(fecha) {
  const d = inicioDelDia(fecha)
  const desfase = (d.getDay() - PRIMER_DIA_SEMANA + 7) % 7
  return sumarDias(d, -desfase)
}

export function inicioDelMes(fecha) {
  const d = inicioDelDia(fecha)
  d.setDate(1)
  return d
}

export function mismoDia(a, b) {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  )
}

/** Días naturales entre dos fechas, ignorando la hora (y los cambios de horario). */
export function diferenciaEnDias(desde, hasta) {
  const a = Date.UTC(desde.getFullYear(), desde.getMonth(), desde.getDate())
  const b = Date.UTC(hasta.getFullYear(), hasta.getMonth(), hasta.getDate())
  return Math.round((b - a) / DIA_MS)
}

const dos = (n) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' del día local: la clave de una casilla del calendario. */
export function claveDia(fecha) {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`
}

/** 'HH:MM' local, para los `<input type="time">`. */
export function claveHora(fecha) {
  return `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`
}

/**
 * Fecha local a partir de 'YYYY-MM-DD' (y opcionalmente 'HH:MM').
 *
 * `new Date('2026-10-01')` se interpreta en UTC, y en Chile eso es el 30 de
 * septiembre a las 21:00: por eso se arma a mano.
 */
export function desdeClave(dia, hora = '00:00') {
  const [a, m, d] = dia.split('-').map(Number)
  const [h, min] = hora.split(':').map(Number)
  return new Date(a, m - 1, d, h || 0, min || 0, 0, 0)
}

/**
 * ISO 8601 con el desfase local explícito: '2026-10-01T10:00:00-03:00'.
 *
 * Es lo que se guarda en el pod. `toISOString()` daría la hora en UTC, que
 * es el mismo instante pero pierde la hora "de pared" con que el socio creó
 * el evento; otra app que lo lea sin conocer su zona lo mostraría mal.
 */
export function isoLocal(fecha) {
  const desfase = -fecha.getTimezoneOffset()
  const signo = desfase >= 0 ? '+' : '-'
  const abs = Math.abs(desfase)
  return (
    `${claveDia(fecha)}T${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}` +
    `${signo}${dos(Math.floor(abs / 60))}:${dos(abs % 60)}`
  )
}

/**
 * Las 42 casillas (6 semanas) de la vista de mes.
 *
 * Siempre seis filas, aunque el mes quepa en cinco: así la cuadrícula no
 * cambia de alto al navegar, que es lo que desorienta.
 */
export function cuadriculaDelMes(fecha) {
  const primero = inicioDeSemana(inicioDelMes(fecha))
  return Array.from({ length: 42 }, (_, i) => sumarDias(primero, i))
}

export function diasDeLaSemana(fecha) {
  const primero = inicioDeSemana(fecha)
  return Array.from({ length: 7 }, (_, i) => sumarDias(primero, i))
}

/** Minutos desde la medianoche local. */
export function minutosDelDia(fecha) {
  return fecha.getHours() * 60 + fecha.getMinutes()
}
