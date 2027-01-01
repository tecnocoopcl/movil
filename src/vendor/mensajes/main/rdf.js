import { Parser, Store } from 'n3'
import { esEmoji } from '../shared/index.js'

/**
 * Solid Chat (https://solid.github.io/chat/) como RDF.
 *
 * Escritura: `index.ttl` del canal y un PATCH N3 de solo inserciones para cada
 * mensaje (basta `acl:Append`). Lectura: tolera además lo que escriben otros
 * clientes (SolidOS): ediciones (`dct:isReplacedBy`) y borrados
 * (`schema:dateDeleted`).
 */

const MEE = 'http://www.w3.org/ns/pim/meeting#'
const FLOW = 'http://www.w3.org/2005/01/wf/flow#'
const DCT = 'http://purl.org/dc/terms/'
const DC = 'http://purl.org/dc/elements/1.1/'
const SIOC = 'http://rdfs.org/sioc/ns#'
const FOAF = 'http://xmlns.com/foaf/0.1/'
const SCHEMA = 'http://schema.org/'
const XSD = 'http://www.w3.org/2001/XMLSchema#'
const ICAL = 'http://www.w3.org/2002/12/cal/ical#'
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
const ACL = 'http://www.w3.org/ns/auth/acl#'

export const TURTLE = 'text/turtle'
export const N3_PATCH = 'text/n3'

const PREFIJOS = `@prefix mee: <${MEE}>.
@prefix flow: <${FLOW}>.
@prefix dct: <${DCT}>.
@prefix dc: <${DC}>.
@prefix sioc: <${SIOC}>.
@prefix foaf: <${FOAF}>.
@prefix xsd: <${XSD}>.
@prefix ical: <${ICAL}>.
`

/** Literal con escapes de Turtle/N3. */
export function literal(texto) {
  return `"${String(texto)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')}"`
}
const fecha = (iso) => `${literal(iso)}^^xsd:dateTime`

/** `index.ttl` del canal. */
export function indexATurtle({ raiz, titulo, dueno, creado, participantes }) {
  const canal = `<${raiz}index.ttl#this>`
  const partes = participantes
    .map((p, i) => `<#p${i}> flow:participant <${p}>; ical:dtstart ${fecha(creado)}.`)
    .join('\n')
  return `${PREFIJOS}
${canal} a mee:LongChat;
  dc:author <${dueno}>;
  dct:created ${fecha(creado)};${titulo ? `\n  dc:title ${literal(titulo)};` : ''}
  flow:participation ${participantes.map((_, i) => `<#p${i}>`).join(', ')}.
${partes}
`
}

/** Lee `index.ttl`. `null` si no es un `mee:LongChat`. */
export function indexDesdeTurtle(texto, url) {
  const store = new Store()
  try {
    store.addQuads(new Parser({ baseIRI: url }).parse(texto))
  } catch {
    return null
  }
  const canales = store.getQuads(null, RDF_TYPE, `${MEE}LongChat`, null)
  const canal = canales.find((q) => q.subject.value === `${url}#this`)?.subject ?? canales[0]?.subject
  if (!canal) return null
  const uno = (pred) => store.getObjects(canal, pred, null)[0]?.value
  const participantes = store
    .getObjects(canal, `${FLOW}participation`, null)
    .flatMap((nodo) => store.getObjects(nodo, `${FLOW}participant`, null).map((o) => o.value))
  return {
    titulo: uno(`${DC}title`),
    dueno: uno(`${DC}author`) ?? '',
    creado: uno(`${DCT}created`) ?? '',
    participantes: [...new Set(participantes)],
  }
}

/**
 * Parche N3 que agrega un mensaje al archivo del día. Solo inserciones, con
 * IRIs absolutos: así lo único que exige el servidor es `Append`, y crea el
 * archivo si no existe.
 */
export function parcheMensaje({ canal, dia, id, autor, contenido, creado, respuestaA }) {
  const m = `<${dia}#${id}>`
  return `@prefix solid: <http://www.w3.org/ns/solid/terms#>.
@prefix mee: <${MEE}>.
@prefix dct: <${DCT}>.
@prefix sioc: <${SIOC}>.
@prefix foaf: <${FOAF}>.
@prefix xsd: <${XSD}>.

_:parche a solid:InsertDeletePatch;
  solid:inserts {
    <${canal}> mee:message ${m}.
    ${m} dct:created ${fecha(creado)};
      sioc:content ${literal(contenido)};
      foaf:maker <${autor}>${respuestaA ? `;\n      sioc:reply_of <${respuestaA}>` : ''}.
  }.
`
}

/** Las clases de `schema:Action` que Solid Chat asocia a un emoji; el resto va como `ReactAction`. */
const ACCIONES = { AgreeAction: '👍', DisagreeAction: '👎', EndorseAction: '⭐️', LikeAction: '❤️' }

/**
 * Parche N3 que agrega una reacción (`schema:Action` con el emoji en
 * `sioc:content`). Solo inserciones, así que no se borra la anterior: vale la
 * última de cada persona, y sin `emoji` lleva `dateDeleted` y la quita.
 */
export function parcheReaccion({ dia, id, autor, emoji, creado, reaccionA }) {
  const clase = Object.keys(ACCIONES).find((c) => ACCIONES[c] === emoji) ?? 'ReactAction'
  return `@prefix solid: <http://www.w3.org/ns/solid/terms#>.
@prefix schema: <${SCHEMA}>.
@prefix dct: <${DCT}>.
@prefix sioc: <${SIOC}>.
@prefix xsd: <${XSD}>.

_:parche a solid:InsertDeletePatch;
  solid:inserts {
    <${dia}#${id}> a schema:${clase};
      schema:agent <${autor}>;
      schema:target <${reaccionA}>;
      dct:created ${fecha(creado)};
      ${emoji ? `sioc:content ${literal(emoji)}` : `schema:dateDeleted ${fecha(creado)}`}.
  }.
`
}

/** Las reacciones de un archivo de día, también las de otros clientes (sin fecha o sin emoji explícito). */
function reaccionesDe(store) {
  return store.getQuads(null, `${SCHEMA}target`, null, null).flatMap(({ subject, object }) => {
    const uno = (pred) => store.getObjects(subject, pred, null)[0]?.value
    const autor = uno(`${SCHEMA}agent`)
    if (!autor) return []
    const clase = uno(RDF_TYPE)?.slice(SCHEMA.length)
    const emoji = uno(`${SCHEMA}dateDeleted`) ? null : (uno(`${SIOC}content`) ?? ACCIONES[clase])
    if (emoji !== null && !esEmoji(emoji)) return []
    const creado = new Date(uno(`${DCT}created`) ?? 0)
    if (Number.isNaN(creado.getTime())) return []
    return [{
      id: subject.value.split('#')[1] ?? subject.value,
      url: subject.value,
      creado: creado.toISOString(),
      autor,
      reaccionA: object.value,
      emoji,
    }]
  })
}

/** Mensajes y reacciones (con `reaccionA`) de un archivo de día, sin ordenar ni resolver ediciones. */
export function diaDesdeTurtle(texto, url) {
  const store = new Store()
  try {
    store.addQuads(new Parser({ baseIRI: url }).parse(texto))
  } catch {
    return []
  }
  const mensajes = []
  for (const q of store.getQuads(null, `${MEE}message`, null, null)) {
    const nodo = q.object
    const uno = (pred) => store.getObjects(nodo, pred, null)[0]?.value
    const contenido = uno(`${SIOC}content`)
    const creado = uno(`${DCT}created`)
    const autor = uno(`${FOAF}maker`)
    if (contenido === undefined || !creado || !autor) continue
    const reemplazadoPor = uno(`${DCT}isReplacedBy`)
    const respuestaA = uno(`${SIOC}reply_of`)
    mensajes.push({
      id: nodo.value.split('#')[1] ?? nodo.value,
      url: nodo.value,
      creado: new Date(creado).toISOString(),
      autor,
      contenido,
      ...(respuestaA ? { respuestaA } : {}),
      ...(reemplazadoPor ? { reemplazadoPor: reemplazadoPor.split('#')[1] ?? reemplazadoPor } : {}),
      ...(uno(`${SCHEMA}dateDeleted`) ? { borrado: true } : {}),
    })
  }
  const vistos = new Set()
  return [...mensajes, ...reaccionesDe(store)].filter((m) => !vistos.has(m.id) && vistos.add(m.id))
}

/** Raíces contenidas en un listado de contenedor (`ldp:contains`). */
export function contenidosDe(texto, url) {
  const store = new Store()
  try {
    store.addQuads(new Parser({ baseIRI: url }).parse(texto))
  } catch {
    return []
  }
  return store.getObjects(null, 'http://www.w3.org/ns/ldp#contains', null).map((o) => o.value)
}

/**
 * ACL del chat (Solid Chat): el dueño todo; cada participante lee y anexa, en
 * la carpeta y en lo que contiene. No pueden reescribir ni borrar.
 */
export function aclDeChat(raiz, dueno, participantes) {
  const otros = participantes.filter((p) => p !== dueno)
  return `@prefix acl: <${ACL}>.

<#dueno> a acl:Authorization;
  acl:agent <${dueno}>;
  acl:accessTo <${raiz}>;
  acl:default <${raiz}>;
  acl:mode acl:Read, acl:Write, acl:Append, acl:Control.
${
  otros.length
    ? `
<#participantes> a acl:Authorization;
  ${otros.map((p) => `acl:agent <${p}>`).join(';\n  ')};
  acl:accessTo <${raiz}>;
  acl:default <${raiz}>;
  acl:mode acl:Read, acl:Append.
`
    : ''
}`
}
