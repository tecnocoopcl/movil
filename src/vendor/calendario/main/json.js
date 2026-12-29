import { esAviso } from '../shared/eventos.js'

/**
 * Eventos y calendarios en JSON (ver ADR-017).
 *
 * Un evento es un recurso `<id>.json` y un calendario, una carpeta con su
 * `calendario.json`: la misma forma de antes —un evento por recurso, para
 * que dos equipos no choquen; un calendario por carpeta, para compartirlo—,
 * solo que en JSON en vez de Turtle. Los eventos viejos en Turtle se leen
 * una vez, al migrar (ver `rdf.js` y `migracion.js`).
 *
 * El JSON guarda los campos tal como los usa la app, con la repetición ya
 * estructurada (no como RRULE): no hay nada que traducir al leer.
 */

export const JSON_TYPE = 'application/json'
const VERSION = 1

export function eventoAJson(evento) {
  const datos = {
    tipo: 'evento',
    version: VERSION,
    titulo: evento.titulo ?? '',
    todoElDia: Boolean(evento.todoElDia),
    inicio: evento.inicio,
    fin: evento.fin,
  }
  if (evento.lugar) datos.lugar = evento.lugar
  if (evento.descripcion) datos.descripcion = evento.descripcion
  if (evento.repeticion) datos.repeticion = evento.repeticion
  if (esAviso(evento.aviso)) datos.aviso = evento.aviso
  if (evento.excepciones?.length) datos.excepciones = [...new Set(evento.excepciones)].sort()
  return JSON.stringify(datos, null, 2)
}

const esFecha = (valor) => typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}/.test(valor)

/**
 * Lee un evento, o null si el recurso no es uno: un `.json` cualquiera
 * dejado en la carpeta desde Archivos no rompe el calendario. Un JSON roto
 * sí lanza: quien lista lo cuenta como ilegible y avisa.
 */
export function eventoDesdeJson(texto, url, calendario) {
  const datos = JSON.parse(texto)
  if (datos?.tipo !== 'evento' || !esFecha(datos.inicio)) return null
  const todoElDia = Boolean(datos.todoElDia)
  const fin = esFecha(datos.fin) ? datos.fin : datos.inicio
  const evento = {
    url,
    calendario,
    titulo: typeof datos.titulo === 'string' ? datos.titulo : '',
    todoElDia,
    inicio: todoElDia ? datos.inicio.slice(0, 10) : datos.inicio,
    fin: todoElDia ? fin.slice(0, 10) : fin,
    lugar: typeof datos.lugar === 'string' ? datos.lugar : '',
    descripcion: typeof datos.descripcion === 'string' ? datos.descripcion : '',
    repeticion: datos.repeticion && typeof datos.repeticion === 'object' ? datos.repeticion : null,
  }
  if (esAviso(datos.aviso)) evento.aviso = datos.aviso
  if (Array.isArray(datos.excepciones) && datos.excepciones.length > 0) {
    evento.excepciones = [...new Set(datos.excepciones.filter(esFecha).map((d) => d.slice(0, 10)))].sort()
  }
  return evento
}

export function calendarioAJson({ nombre, color }) {
  return JSON.stringify({ tipo: 'calendario', version: VERSION, nombre, color }, null, 2)
}

export function calendarioDesdeJson(texto) {
  try {
    const datos = JSON.parse(texto)
    if (datos?.tipo !== 'calendario') return null
    return {
      nombre: typeof datos.nombre === 'string' ? datos.nombre : '',
      color: typeof datos.color === 'string' ? datos.color : '',
    }
  } catch {
    return null
  }
}
