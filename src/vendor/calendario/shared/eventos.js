import {
  claveDia,
  desdeClave,
  diferenciaEnDias,
  inicioDelDia,
  isoLocal,
  sumarDias,
} from './fechas.js'

/**
 * Qué es un evento y cuándo ocurre.
 *
 * Un evento cruza el puente IPC como objeto plano:
 *
 *   {
 *     url?, calendario, etag?,
 *     titulo, todoElDia,
 *     inicio, fin,          // todo el día: 'YYYY-MM-DD' (fin INCLUSIVO)
 *                           // con hora:    ISO con desfase ('…T10:00:00-03:00')
 *     lugar?, descripcion?,
 *     repeticion?: { frecuencia, intervalo, veces?, hasta? },
 *     aviso?: 10,           // minutos antes; sin él, no avisa (ver AVISOS)
 *     excepciones?: ['YYYY-MM-DD', …]  // ocurrencias borradas de una serie
 *   }
 *
 * El fin de un evento de todo el día es inclusivo —como lo escribe el socio,
 * "del 3 al 5"— y no exclusivo como en iCalendar. `schema:endDate` no dice
 * nada al respecto y lo inclusivo es lo que lee bien un humano, o una app
 * que muestre el triple tal cual.
 */

export const FRECUENCIAS = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']

/** Tope de vueltas al expandir una serie: una regla rota no puede colgar la vista. */
const MAX_ITERACIONES = 20000

export const COLORES = ['#4f7cf7', '#1fa971', '#e8833a', '#d9486b', '#8b5cf6', '#0ea5b7', '#b58a1b', '#6b7280']

const luminancia = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Color del texto sobre un evento pintado con el color de su calendario:
 * blanco si llega a 4,5:1 (WCAG AA), si no casi negro. Se calcula en vez de
 * oscurecer la paleta porque el color de cada calendario ya está guardado en
 * el pod. Lo que no es un `#rrggbb` es el acento del tema, y va con su texto.
 */
export function textoSobre(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return 'var(--esp-accent-text)'
  return 1.05 / (luminancia(color) + 0.05) >= 4.5 ? '#fff' : '#12131a'
}

export const SIN_TITULO = '(sin título)'

// --- Avisos ------------------------------------------------------------------
//
// `aviso` son los minutos de anticipación con que el celular avisa del evento,
// contados desde su inicio. Los de todo el día no tienen hora: se cuentan desde
// las 9:00 de su primer día. Los manda la API de la cooperativa (ADR-052).

/** Hora desde la que se cuenta el aviso de un evento de todo el día. */
export const HORA_AVISO_TODO_EL_DIA = 9

/** Tope de anticipación: cuatro semanas. */
export const AVISO_MAXIMO = 28 * 24 * 60

export const AVISOS = [
  { minutos: 0, texto: 'A la hora' },
  { minutos: 5, texto: '5 minutos antes' },
  { minutos: 10, texto: '10 minutos antes' },
  { minutos: 30, texto: '30 minutos antes' },
  { minutos: 60, texto: '1 hora antes' },
  { minutos: 1440, texto: '1 día antes' },
]

export const AVISOS_TODO_EL_DIA = [
  { minutos: 0, texto: 'El mismo día, a las 9:00' },
  { minutos: 1440, texto: 'El día antes, a las 9:00' },
]

/** El aviso que trae un evento nuevo. */
export const avisoPorDefecto = (todoElDia) => (todoElDia ? 0 : 10)

export const esAviso = (valor) => Number.isInteger(valor) && valor >= 0 && valor <= AVISO_MAXIMO

/**
 * Las opciones para elegir, con la del evento aunque no sea de las de siempre:
 * abrir y guardar un evento con otro aviso no puede cambiárselo.
 */
export function opcionesDeAviso(todoElDia, actual) {
  const opciones = todoElDia ? AVISOS_TODO_EL_DIA : AVISOS
  if (actual == null || opciones.some((o) => o.minutos === actual)) return opciones
  return [...opciones, { minutos: actual, texto: `${actual} minutos antes` }].sort((a, b) => a.minutos - b.minutos)
}

/** Instante de inicio y fin (EXCLUSIVO) de la primera ocurrencia. */
export function rangoDelEvento(evento) {
  if (evento.todoElDia) {
    const inicio = desdeClave(evento.inicio.slice(0, 10))
    const ultimo = desdeClave(evento.fin.slice(0, 10))
    return { inicio, fin: sumarDias(ultimo, 1) }
  }
  return { inicio: new Date(evento.inicio), fin: new Date(evento.fin) }
}

/**
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function validarEvento(evento) {
  if (!evento || typeof evento !== 'object') return { ok: false, reason: 'evento inválido' }
  if (typeof evento.calendario !== 'string' || !evento.calendario.endsWith('/')) {
    return { ok: false, reason: 'el evento necesita un calendario' }
  }
  if (typeof evento.titulo !== 'string') return { ok: false, reason: 'título inválido' }
  if (evento.titulo.length > 500) return { ok: false, reason: 'el título es demasiado largo' }
  if (evento.todoElDia) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(evento.inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(evento.fin)) {
      return { ok: false, reason: 'fechas inválidas' }
    }
  }
  const { inicio, fin } = rangoDelEvento(evento)
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime())) {
    return { ok: false, reason: 'fechas inválidas' }
  }
  if (fin < inicio) return { ok: false, reason: 'el evento termina antes de empezar' }
  if (evento.aviso != null && !esAviso(evento.aviso)) return { ok: false, reason: 'aviso inválido' }
  const r = evento.repeticion
  if (r) {
    if (!FRECUENCIAS.includes(r.frecuencia)) return { ok: false, reason: 'frecuencia desconocida' }
    if (!Number.isInteger(r.intervalo) || r.intervalo < 1 || r.intervalo > 999) {
      return { ok: false, reason: 'el intervalo debe ser un número entero positivo' }
    }
    if (r.veces != null && (!Number.isInteger(r.veces) || r.veces < 1)) {
      return { ok: false, reason: 'el número de repeticiones debe ser positivo' }
    }
    if (r.hasta != null && !/^\d{4}-\d{2}-\d{2}$/.test(r.hasta)) {
      return { ok: false, reason: 'fecha de término inválida' }
    }
    if (r.hasta != null && r.hasta < claveDia(inicio)) {
      return { ok: false, reason: 'la repetición termina antes de empezar' }
    }
  }
  return { ok: true }
}

// --- RRULE -----------------------------------------------------------------
//
// La repetición se guarda como una RRULE de iCalendar (`ical:rrule`), el
// formato que entiende cualquier otro calendario. Solo el subconjunto que la
// UI puede producir: FREQ, INTERVAL, COUNT y UNTIL. Una regla ajena con más
// partes (BYDAY=MO,WE…) se conserva al leer pero se expande de forma
// aproximada; ver ADR-010.

export function aRRule(repeticion) {
  if (!repeticion) return null
  const partes = [`FREQ=${repeticion.frecuencia}`]
  if (repeticion.intervalo && repeticion.intervalo !== 1) partes.push(`INTERVAL=${repeticion.intervalo}`)
  if (repeticion.veces) partes.push(`COUNT=${repeticion.veces}`)
  else if (repeticion.hasta) partes.push(`UNTIL=${repeticion.hasta.replaceAll('-', '')}`)
  return partes.join(';')
}

export function desdeRRule(texto) {
  if (typeof texto !== 'string' || texto.trim() === '') return null
  const partes = Object.fromEntries(
    texto
      .replace(/^RRULE:/i, '')
      .split(';')
      .map((p) => p.split('='))
      .filter((kv) => kv.length === 2)
      .map(([k, v]) => [k.trim().toUpperCase(), v.trim()]),
  )
  const frecuencia = partes.FREQ?.toUpperCase()
  if (!FRECUENCIAS.includes(frecuencia)) return null
  const repeticion = { frecuencia, intervalo: Math.max(1, Number.parseInt(partes.INTERVAL ?? '1', 10) || 1) }
  if (partes.COUNT) {
    const veces = Number.parseInt(partes.COUNT, 10)
    if (veces > 0) repeticion.veces = veces
  } else if (partes.UNTIL) {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(partes.UNTIL)
    if (m) repeticion.hasta = `${m[1]}-${m[2]}-${m[3]}`
  }
  return repeticion
}

// --- Expansión de series ---------------------------------------------------

/**
 * Inicio de la n-ésima vuelta de la regla, o null si esa fecha no existe
 * (31 de un mes de 30 días, 29 de febrero de un año no bisiesto). Como en
 * RFC 5545, esas vueltas se saltan y no cuentan para COUNT.
 */
function vuelta(inicio, repeticion, n) {
  const paso = n * repeticion.intervalo
  switch (repeticion.frecuencia) {
    case 'DAILY':
      return sumarDias(inicio, paso)
    case 'WEEKLY':
      return sumarDias(inicio, 7 * paso)
    case 'MONTHLY':
    case 'YEARLY': {
      const meses = repeticion.frecuencia === 'MONTHLY' ? paso : 12 * paso
      const d = new Date(inicio)
      d.setDate(1)
      d.setMonth(d.getMonth() + meses)
      d.setDate(inicio.getDate())
      return d.getDate() === inicio.getDate() ? d : null
    }
    default:
      return null
  }
}

/**
 * Ocurrencias de UN evento que se solapan con [desde, hasta).
 *
 * @returns {{ inicio: Date, fin: Date, clave: string }[]}
 *   `clave` es el día local de inicio de la ocurrencia: identifica una
 *   ocurrencia dentro de su serie y es lo que se guarda en `excepciones`.
 */
export function ocurrencias(evento, desde, hasta) {
  const base = rangoDelEvento(evento)
  const duracionMs = base.fin - base.inicio
  const duracionDias = diferenciaEnDias(base.inicio, base.fin)
  const finDe = (inicio) => (evento.todoElDia ? sumarDias(inicio, duracionDias) : new Date(inicio.getTime() + duracionMs))
  // Un evento de duración cero (un recordatorio a las 10:00) igual tiene que
  // aparecer en la franja donde cae.
  const solapa = (inicio, fin) => inicio < hasta && (fin > desde || (fin.getTime() === inicio.getTime() && inicio >= desde))

  const r = evento.repeticion
  if (!r) {
    return solapa(base.inicio, base.fin) ? [{ inicio: base.inicio, fin: base.fin, clave: claveDia(base.inicio) }] : []
  }

  const excepciones = new Set(evento.excepciones ?? [])
  const hastaRegla = r.hasta ? sumarDias(desdeClave(r.hasta), 1) : null
  const resultado = []

  // En las reglas diarias y semanales toda vuelta existe, así que se puede
  // saltar directo a la primera que podría tocar el rango en vez de recorrer
  // años de un evento diario creado hace tiempo. COUNT sigue siendo correcto
  // porque aquí el índice de vuelta ES el número de ocurrencia.
  let n = 0
  if (r.frecuencia === 'DAILY' || r.frecuencia === 'WEEKLY') {
    const pasoDias = (r.frecuencia === 'DAILY' ? 1 : 7) * r.intervalo
    const dias = diferenciaEnDias(base.inicio, desde) - duracionDias
    n = Math.max(0, Math.floor(dias / pasoDias) - 1)
  }

  let contadas = n
  for (let i = 0; i < MAX_ITERACIONES; i++, n++) {
    const inicio = vuelta(base.inicio, r, n)
    if (inicio === null) continue
    if (r.veces != null && contadas >= r.veces) break
    contadas++
    if (hastaRegla && inicio >= hastaRegla) break
    if (inicio >= hasta) break
    const fin = finDe(inicio)
    const clave = claveDia(inicio)
    if (!excepciones.has(clave) && solapa(inicio, fin)) resultado.push({ inicio, fin, clave })
  }
  return resultado
}

/**
 * Todas las ocurrencias de varios eventos en [desde, hasta), ordenadas: las
 * de todo el día primero y luego por hora de inicio.
 */
export function ocurrenciasEnRango(eventos, desde, hasta) {
  const todas = []
  for (const evento of eventos) {
    for (const o of ocurrencias(evento, desde, hasta)) {
      todas.push({ ...o, evento, id: `${evento.url ?? ''}#${o.clave}` })
    }
  }
  return todas.sort(compararOcurrencias)
}

export function compararOcurrencias(a, b) {
  if (a.evento.todoElDia !== b.evento.todoElDia) return a.evento.todoElDia ? -1 : 1
  return a.inicio - b.inicio || b.fin - a.fin || a.evento.titulo.localeCompare(b.evento.titulo, 'es')
}

/**
 * Reparte ocurrencias por día (clave 'YYYY-MM-DD'). Una ocurrencia que dura
 * varios días aparece en cada uno; una que termina justo a medianoche no se
 * cuela en el día siguiente.
 */
export function porDia(ocurrenciasOrdenadas) {
  const mapa = new Map()
  for (const o of ocurrenciasOrdenadas) {
    let dia = inicioDelDia(o.inicio)
    do {
      const clave = claveDia(dia)
      if (!mapa.has(clave)) mapa.set(clave, [])
      mapa.get(clave).push(o)
      dia = sumarDias(dia, 1)
    } while (dia < o.fin)
  }
  return mapa
}

/**
 * Columnas para eventos con hora que se pisan en la vista de día o semana.
 *
 * Se agrupan los que se solapan en cadena y, dentro de cada grupo, cada uno
 * va a la primera columna libre. Todos los del grupo comparten el mismo
 * número de columnas, así que se alinean.
 *
 * @template {{ inicio: Date, fin: Date }} T
 * @param {T[]} items
 * @returns {(T & { columna: number, columnas: number })[]}
 */
export function distribuirEnColumnas(items) {
  const ordenados = [...items].sort((a, b) => a.inicio - b.inicio || b.fin - a.fin)
  const resultado = []
  let grupo = []
  let finesDeColumna = []
  let finDelGrupo = -Infinity

  const cerrarGrupo = () => {
    for (const item of grupo) resultado.push({ ...item.item, columna: item.columna, columnas: finesDeColumna.length })
    grupo = []
    finesDeColumna = []
  }

  for (const item of ordenados) {
    // Un evento de duración cero ocupa, a efectos de dibujo, al menos 15 min.
    const fin = Math.max(item.fin.getTime(), item.inicio.getTime() + 15 * 60 * 1000)
    if (item.inicio.getTime() >= finDelGrupo) {
      cerrarGrupo()
      finDelGrupo = -Infinity
    }
    let columna = finesDeColumna.findIndex((f) => f <= item.inicio.getTime())
    if (columna === -1) {
      columna = finesDeColumna.length
      finesDeColumna.push(fin)
    } else {
      finesDeColumna[columna] = fin
    }
    grupo.push({ item, columna })
    finDelGrupo = Math.max(finDelGrupo, fin)
  }
  cerrarGrupo()
  return resultado
}

// --- Texto para la UI --------------------------------------------------------

const diaSemana = (fecha) => fecha.toLocaleDateString('es-CL', { weekday: 'long' })
const diaYMes = (fecha) => fecha.toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })

export function describirRepeticion(repeticion, inicio) {
  if (!repeticion) return 'No se repite'
  const { frecuencia, intervalo } = repeticion
  const cada = (singular, plural) => (intervalo === 1 ? `Cada ${singular}` : `Cada ${intervalo} ${plural}`)
  let texto
  switch (frecuencia) {
    case 'DAILY':
      texto = intervalo === 1 ? 'Todos los días' : `Cada ${intervalo} días`
      break
    case 'WEEKLY':
      texto = `${cada('semana', 'semanas')}, los ${diaSemana(inicio)}`
      break
    case 'MONTHLY':
      texto = `${cada('mes', 'meses')}, el día ${inicio.getDate()}`
      break
    case 'YEARLY':
      texto = `${cada('año', 'años')}, el ${diaYMes(inicio)}`
      break
    default:
      return 'Se repite'
  }
  if (repeticion.veces) texto += `, ${repeticion.veces} ${repeticion.veces === 1 ? 'vez' : 'veces'}`
  else if (repeticion.hasta) {
    texto += `, hasta el ${desdeClave(repeticion.hasta).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })}`
  }
  return texto
}

/**
 * Un evento nuevo de una hora (o de un día) a partir de un instante: lo que
 * se propone al hacer clic en una franja vacía.
 */
export function eventoNuevo(calendario, inicio, { todoElDia = false } = {}) {
  if (todoElDia) {
    const dia = claveDia(inicio)
    return {
      calendario,
      titulo: '',
      todoElDia: true,
      inicio: dia,
      fin: dia,
      lugar: '',
      descripcion: '',
      repeticion: null,
      aviso: avisoPorDefecto(true),
    }
  }
  const fin = new Date(inicio.getTime() + 60 * 60 * 1000)
  return {
    calendario,
    titulo: '',
    todoElDia: false,
    inicio: isoLocal(inicio),
    fin: isoLocal(fin),
    lugar: '',
    descripcion: '',
    repeticion: null,
    aviso: avisoPorDefecto(false),
  }
}

/**
 * Nombre de contenedor para un calendario nuevo: "Reuniones de la coop" →
 * "reuniones-de-la-coop". Sin tildes ni espacios, para que la URL sea
 * legible si se comparte o se mira desde Archivos.
 */
export function slugCalendario(nombre) {
  const slug = String(nombre ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'calendario'
}

// --- Series: editar una ocurrencia -------------------------------------------

/**
 * Fechas de una ocurrencia en el formato de un evento (lo que muestra el
 * diálogo al abrir, por ejemplo, el jueves 8 de una serie semanal).
 */
export function fechasDeOcurrencia(evento, inicio, fin) {
  if (evento.todoElDia) return { inicio: claveDia(inicio), fin: claveDia(sumarDias(fin, -1)) }
  return { inicio: isoLocal(inicio), fin: isoLocal(fin) }
}

/**
 * La serie entera con lo que el socio cambió al editar UNA de sus
 * ocurrencias y elegir "todos los eventos".
 *
 * El diálogo muestra las fechas de la ocurrencia, no las de la serie: si la
 * del jueves 8 pasa de 10:00 a 11:00, lo que se quiere es que TODAS pasen a
 * las 11:00, no que la serie empiece el 8. Así que el cambio se aplica como
 * desplazamiento sobre el inicio de la serie: tantos días como se movió la
 * ocurrencia, y la hora de pared nueva.
 *
 * Si la serie se corre de día, sus excepciones dejan de apuntar a
 * ocurrencias reales y se descartan (lo mismo hace Google Calendar).
 */
export function aplicarASerie(serie, ocurrenciaInicio, borrador) {
  const base = rangoDelEvento(serie)
  const nuevo = rangoDelEvento(borrador)
  const dias = diferenciaEnDias(ocurrenciaInicio, nuevo.inicio)
  const inicio = sumarDias(inicioDelDia(base.inicio), dias)
  const resultado = { ...serie, ...borrador, url: serie.url, etag: serie.etag }

  if (borrador.todoElDia) {
    const largo = diferenciaEnDias(nuevo.inicio, nuevo.fin)
    resultado.inicio = claveDia(inicio)
    resultado.fin = claveDia(sumarDias(inicio, largo - 1))
  } else {
    inicio.setHours(nuevo.inicio.getHours(), nuevo.inicio.getMinutes(), 0, 0)
    resultado.inicio = isoLocal(inicio)
    resultado.fin = isoLocal(new Date(inicio.getTime() + (nuevo.fin - nuevo.inicio)))
  }
  resultado.excepciones = dias === 0 ? (serie.excepciones ?? []) : []
  if (resultado.excepciones.length === 0) delete resultado.excepciones
  return resultado
}

/** La serie sin la ocurrencia de `clave` ("solo este evento"). */
export function sinOcurrencia(serie, clave) {
  return { ...serie, excepciones: [...new Set([...(serie.excepciones ?? []), clave])].sort() }
}

/**
 * La serie cortada justo antes de una ocurrencia ("este y los siguientes").
 * Devuelve null si la ocurrencia es la primera: cortar ahí es borrar la
 * serie entera.
 */
export function cortarSerieAntesDe(serie, ocurrenciaInicio) {
  const primera = rangoDelEvento(serie).inicio
  if (diferenciaEnDias(primera, ocurrenciaInicio) <= 0) return null
  const { veces: _veces, ...repeticion } = serie.repeticion
  return { ...serie, repeticion: { ...repeticion, hasta: claveDia(sumarDias(ocurrenciaInicio, -1)) } }
}
