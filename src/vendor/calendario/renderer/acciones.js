import { aplicarASerie, cortarSerieAntesDe, sinOcurrencia } from '../shared/index.js'

/**
 * Qué escrituras hace falta para guardar o borrar lo que se está editando.
 *
 * Lo comparten la vista de escritorio y la del celular: las dos editan lo
 * mismo, y la lógica de series (solo este, todos, este y los siguientes)
 * tiene que ser una sola. Cada paso es una función que devuelve la promesa
 * `{ ok, value | error }` del servicio.
 *
 * `editando` es `{ borrador, serie?, ocurrencia? }`: con `serie`, lo abierto
 * es una ocurrencia de un evento que se repite.
 */
export function pasosParaGuardar(cal, editando, evento, alcance) {
  const { serie, ocurrencia } = editando ?? {}
  if (serie && alcance === 'esta') {
    // "Solo este": la serie gana una excepción y la ocurrencia editada
    // pasa a ser un evento suelto.
    const { url: _url, etag: _etag, excepciones: _exc, ...suelto } = evento
    return [
      () => cal.guardarEvento(sinOcurrencia(serie, ocurrencia.clave)),
      () => cal.guardarEvento({ ...suelto, repeticion: null }),
    ]
  }
  if (serie) return [() => cal.guardarEvento(aplicarASerie(serie, ocurrencia.inicio, evento))]
  return [() => cal.guardarEvento(evento)]
}

export function pasosParaBorrar(cal, editando, alcance) {
  const { borrador, serie, ocurrencia } = editando ?? {}
  if (serie && alcance === 'esta') return [() => cal.guardarEvento(sinOcurrencia(serie, ocurrencia.clave))]
  if (serie && alcance === 'siguientes') {
    const cortada = cortarSerieAntesDe(serie, ocurrencia.inicio)
    return [cortada ? () => cal.guardarEvento(cortada) : () => cal.borrarEvento(serie.url, serie.etag)]
  }
  const objetivo = serie ?? borrador
  return [() => cal.borrarEvento(objetivo.url, objetivo.etag)]
}
