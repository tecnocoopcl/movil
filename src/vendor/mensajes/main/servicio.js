import { randomUUID } from '../../almacen/nodo.js'
import { buildActivity } from '../../solid-core/ldn.js'
import {
  chatDirecto, conCitas, conReacciones, contarNoLeidos, esEmoji, esMensajeDe, esRaizConocida, limpiarTexto, mensajesVisibles, mezclarChats, parsearDestinatarios,
} from '../shared/index.js'
import {
  MensajesError, agregarParticipantes, crearChat, enviarMensaje, leerChat, leerDia, raizDeCanal, sellarMensaje, sellarReaccion, ultimosDias, yaLlego,
} from './operations.js'

/** Tope de chats por cuenta: cualquiera puede mandar una invitación. */
export const MAX_CHATS = 200
const VISTA_PREVIA = 120
const DIAS = 3
const DIAS_MAS = 7
/** Respuestas que no cambian por insistir. Un 401 es de la sesión, que se renueva. */
const DEFINITIVOS = new Set([400, 403, 404, 405, 413, 415, 422])

const resumen = (m) => ({ creado: m.creado, autor: m.autor, texto: m.contenido.slice(0, VISTA_PREVIA) })

/**
 * Mensajes por el pod (ADR-029), sobre el almacén del equipo (ADR-054): se lee
 * y se escribe aquí, y el pod se pone al día aparte.
 *
 * El renderer solo puede nombrar chats de la lista: el broker deja leer y
 * anexar a los chats ajenos, así que aquí se cierra el resto.
 *
 * @param {object} deps
 * @param {() => string|null} deps.getCuenta de quién son los datos, haya o no conexión
 * @param {(webId: string) => object} deps.getAlmacen
 * @param {(webId: string) => Promise<{ base: string, fetch: typeof fetch } | null>} deps.getPod `null` si esa cuenta no tiene sesión
 * @param {(webId: string, activity: object) => Promise<boolean>} deps.avisar deja la actividad en el buzón de `webId`; `false` si no tiene
 * @param {(roots: string[]) => void} deps.setForeignChats informa al broker qué chats se pueden tocar
 * @param {(canal: string, datos: unknown) => void} deps.emitir
 * @param {(raiz: string) => void} [deps.alLeer] el chat se abrió: marcar sus avisos como leídos
 * @param {() => void} [deps.alEscribir] hay algo nuevo que respaldar
 */
export function crearMensajes({ getCuenta, getAlmacen, getPod, avisar, setForeignChats, emitir, alLeer = () => {}, alEscribir = () => {} }) {
  const cuentas = new Map()
  let abierto = null
  let silenciados = new Set()

  /** Los documentos de una cuenta. Cada operación se queda con los suyos aunque la cuenta cambie a la mitad. */
  function de(webId) {
    if (!cuentas.has(webId)) {
      const almacen = getAlmacen(webId)
      const c = {
        yo: webId,
        ultimoEnvio: 0,
        lista: almacen.documento('chats', { ruta: 'chats.json', vacio: { chats: [] }, mezclar: mezclarChats }),
        historial: (raiz) =>
          almacen.documento(`chat-${raiz}`, { vacio: { dias: {}, hayMas: false } }),
      }
      c.cola = almacen.cola('por-enviar', (tarea, pod, anotar) => entregar(c, tarea, pod, anotar))
      cuentas.set(webId, c)
    }
    return cuentas.get(webId)
  }
  function actual() {
    const webId = getCuenta()
    if (!webId) throw new MensajesError('Inicia sesión para escribir por internet.')
    return de(webId)
  }

  const chatsDe = async (c) => (await c.lista.leer()).chats
  async function buscar(c, raiz) {
    const chats = await chatsDe(c)
    if (!esRaizConocida(chats, raiz)) throw new MensajesError('Ese chat no está en tu lista.')
    return chats.find((x) => x.raiz === raiz)
  }

  async function cambiarLista(c, fn) {
    const { chats } = await c.lista.cambiar(({ chats: antes }) => ({ chats: fn(antes) }))
    if (c.yo === getCuenta()) silenciados = new Set(chats.filter((x) => x.silenciado).map((x) => x.raiz))
    emitir('mensajes:cambio', null)
    alEscribir()
  }
  const cambiarChat = (c, raiz, datos) =>
    cambiarLista(c, (chats) => chats.map((x) => (x.raiz === raiz ? { ...x, ...(typeof datos === 'function' ? datos(x) : datos) } : x)))

  async function conectar(c, otras = []) {
    const pod = await getPod(c.yo)
    if (!pod) throw new MensajesError('Sin conexión con tu pod.')
    setForeignChats([...(await chatsDe(c)).map((x) => x.raiz), ...otras])
    return pod
  }

  const guardados = async (c, raiz) => mensajesVisibles(Object.values((await c.historial(raiz).leer()).dias).flat())

  async function porEnviar(c, raiz) {
    const { dias } = await c.historial(raiz).leer()
    const llegados = new Set(Object.values(dias).flat().map((m) => m.id))
    return (await c.cola.leer())
      .filter((t) => t.grupo === raiz && !t.reaccionA && !llegados.has(t.sello?.id))
      .map((t) => ({
        id: t.id, url: '', creado: t.escrito, autor: c.yo, contenido: t.texto,
        ...(t.respuestaA ? { respuestaA: t.respuestaA } : {}),
        ...(t.error ? { estado: 'error', error: t.error } : { estado: 'pendiente' }),
      }))
  }

  /** Lo que hay en el equipo, sin tocar la red. */
  async function cargar(c, raiz) {
    const chat = await buscar(c, raiz)
    const { dias, hayMas } = await c.historial(raiz).leer()
    const mensajes = [...(await guardados(c, raiz)), ...(await porEnviar(c, raiz))]
    const todos = Object.values(dias).flat()
    const reacciones = (await c.cola.leer())
      .filter((t) => t.grupo === raiz && t.reaccionA)
      .map(({ reaccionA, emoji }) => ({ reaccionA, emoji, autor: c.yo }))
    return { mensajes: conReacciones(conCitas(mensajes, todos), todos, reacciones), hayMas, chat }
  }

  /** Trae del pod lo que falta de un chat. Con `mas`, también una semana más atrás. */
  async function refrescar(c, raiz, { mas = false, pod } = {}) {
    const { fetch } = pod ?? (await conectar(c))
    const historial = c.historial(raiz)
    const conocidos = Object.keys((await historial.leer()).dias).sort()
    const hasta = conocidos.at(-1)
    const { dias, hayMas } = await ultimosDias(raiz, mas ? conocidos.length + DIAS_MAS : DIAS, { fetch, hasta })
    // Los días viejos ya guardados no cambian: solo se releen los últimos.
    const porBajar = dias.filter((url, i) => i < DIAS || url >= hasta || !conocidos.includes(url))
    const bajados = await Promise.all(porBajar.map(async (url) => [url, await leerDia(url, { fetch })]))

    const masViejo = dias.at(-1)
    // Tanto tiempo sin abrirlo que no empalma: se parte de nuevo, antes que mostrar un hueco.
    const hueco = hayMas && hasta !== undefined && masViejo > hasta
    await historial.cambiar((v) => {
      const juntos = hueco ? {} : { ...v.dias }
      for (const [url, mensajes] of bajados) {
        const ids = new Set(mensajes.map((m) => m.id))
        // Uno propio pudo llegar mientras se leía.
        juntos[url] = [...mensajes, ...(juntos[url] ?? []).filter((m) => !ids.has(m.id))]
      }
      return { dias: juntos, hayMas: hueco || !conocidos.length || masViejo <= conocidos[0] ? hayMas : v.hayMas }
    })
    const ultimo = (await guardados(c, raiz)).at(-1)
    if (ultimo) await cambiarChat(c, raiz, (x) => ((x.ultimo?.creado ?? '') < ultimo.creado ? { ultimo: resumen(ultimo) } : {}))
  }

  /** Avisa a cada participante menos a mí; devuelve a quiénes no se pudo (sin buzón o error). */
  async function avisarA(c, participantes, actividad) {
    const fallidos = []
    await Promise.all(
      participantes
        .filter((p) => p !== c.yo)
        .map(async (p) => {
          try {
            if (!(await avisar(p, actividad))) fallidos.push(p)
          } catch {
            fallidos.push(p)
          }
        }),
    )
    return fallidos
  }

  const invitacion = (c, chat) =>
    buildActivity({
      type: 'Invite',
      actor: c.yo,
      object: `${chat.raiz}index.ttl#this`,
      ...(chat.titulo ? { name: chat.titulo } : {}),
    })

  /** Entrega un mensaje o una reacción de la cola. Puede ser un reintento cuya respuesta se perdió: primero se mira si ya llegó. */
  async function entregar(c, tarea, { fetch }, anotar) {
    const chat = (await chatsDe(c)).find((x) => x.raiz === tarea.grupo)
    if (!chat && tarea.reaccionA) return
    if (!chat) throw Object.assign(new MensajesError('Ese chat ya no está en tu lista.'), { definitivo: true })
    let mensaje = tarea.sello
    try {
      if (!mensaje || !(await yaLlego(mensaje, { fetch }))) {
        // Al vaciar la cola salen varios en el mismo milisegundo, y el orden es la hora.
        c.ultimoEnvio = Math.max(Date.now(), c.ultimoEnvio + 1)
        const ahora = new Date(c.ultimoEnvio)
        mensaje = tarea.reaccionA
          ? sellarReaccion(chat, tarea, c.yo, { ahora })
          : sellarMensaje(chat, tarea.texto, c.yo, { ahora, respuestaA: tarea.respuestaA })
        await anotar({ sello: mensaje })
        await enviarMensaje(chat, mensaje, { fetch })
      }
    } catch (err) {
      if (!DEFINITIVOS.has(err.status)) throw err
      // Una reacción rechazada no se queda esperando como un mensaje: se deshace y se dice.
      if (tarea.reaccionA) return emitir('mensajes:reaccion-rechazada', { raiz: chat.raiz, error: err.message })
      err.definitivo = true
      throw err
    }
    const [dia] = mensaje.url.split('#')
    await c.historial(chat.raiz).cambiar((v) => {
      const delDia = v.dias[dia] ?? []
      return delDia.some((m) => m.id === mensaje.id) ? v : { ...v, dias: { ...v.dias, [dia]: [...delDia, mensaje] } }
    })
    // Sin aviso a los demás: su buzón diría que les escribieron. La ven al refrescar el chat.
    if (mensaje.reaccionA) return emitir('mensajes:actualizado', chat.raiz)
    await cambiarChat(c, chat.raiz, { ultimo: resumen(mensaje), ultimoLeido: mensaje.creado })
    emitir('mensajes:actualizado', chat.raiz)
    // Si el aviso no llega, el mensaje igual está en el chat: se verá al abrirlo.
    void avisarA(
      c,
      chat.participantes,
      buildActivity({ type: 'Create', actor: c.yo, object: mensaje.url, context: chat.raiz, summary: resumen(mensaje).texto }),
    ).then((sinBuzon) => {
      if (sinBuzon.length) emitir('mensajes:sin-buzon', { raiz: chat.raiz, sinBuzon })
    })
  }

  function destinatarios(c, para) {
    const { webIds, invalidos } = parsearDestinatarios(para, c.yo)
    if (invalidos.length) throw new MensajesError(`No es un socio de la cooperativa: ${invalidos.join(', ')}.`)
    return webIds
  }

  return {
    async chats() {
      const webId = getCuenta()
      if (!webId) return { yo: null, chats: [] }
      const c = de(webId)
      const chats = await Promise.all(
        (await chatsDe(c)).map(async (chat) => {
          const pendiente = (await porEnviar(c, chat.raiz)).at(-1)
          return {
            ...chat,
            ...(pendiente ? { ultimo: resumen(pendiente) } : {}),
            noLeidos: contarNoLeidos(await guardados(c, chat.raiz), chat.ultimoLeido, webId),
          }
        }),
      )
      const orden = (x) => x.ultimo?.creado ?? x.creado ?? ''
      return { yo: webId, chats: chats.sort((a, b) => orden(b).localeCompare(orden(a))) }
    },

    async crear({ para, titulo } = {}) {
      const c = actual()
      const chats = await chatsDe(c)
      const webIds = destinatarios(c, para)
      if (webIds.length === 0) throw new MensajesError('Escribe a quién quieres escribirle.')
      const nombre = String(titulo ?? '').trim().slice(0, 80)
      const existente = !nombre && webIds.length === 1 ? chatDirecto(chats, c.yo, webIds[0]) : null
      if (existente) return { chat: existente, sinBuzon: [] }
      if (chats.length >= MAX_CHATS) throw new MensajesError('Tienes demasiados chats; archiva alguno.')
      // Crear un chat le da permisos a otros en el pod: eso sí necesita conexión.
      const { base, fetch } = await conectar(c)
      const nuevo = await crearChat(
        { raizDatos: new URL('data/', base).href, yo: c.yo, participantes: webIds, titulo: nombre || undefined },
        { fetch },
      )
      const chat = { ...nuevo, ultimoLeido: nuevo.creado }
      await cambiarLista(c, (antes) => [...antes, chat])
      return { chat, sinBuzon: await avisarA(c, chat.participantes, invitacion(c, chat)) }
    },

    cargar: (raiz) => cargar(actual(), raiz),

    async refrescar(raiz, mas) {
      const c = actual()
      await buscar(c, raiz)
      await refrescar(c, raiz, { mas: mas === true })
      return cargar(c, raiz)
    },

    /** Queda en el equipo al instante; sale cuando haya conexión. `respuestaA`: la URL del mensaje al que responde. */
    async enviar(raiz, texto, respuestaA) {
      const c = actual()
      await buscar(c, raiz)
      const contenido = limpiarTexto(texto)
      if (!contenido) throw new MensajesError('El mensaje está vacío.')
      if (respuestaA && !esMensajeDe(raiz, respuestaA)) throw new MensajesError('Ese mensaje no es de este chat.')
      await c.cola.agregar({
        id: randomUUID(), grupo: raiz, texto: contenido, escrito: new Date().toISOString(),
        ...(respuestaA ? { respuestaA } : {}),
      })
      emitir('mensajes:actualizado', raiz)
      alEscribir()
    },

    /** Reacciona al mensaje `url`; reemplaza la reacción anterior. `emoji: null` la quita. */
    async reaccionar(raiz, url, emoji) {
      const c = actual()
      await buscar(c, raiz)
      if (!esMensajeDe(raiz, url)) throw new MensajesError('Ese mensaje no es de este chat.')
      if (emoji !== null && !esEmoji(emoji)) throw new MensajesError('Eso no es un emoji.')
      await c.cola.agregar({ id: randomUUID(), grupo: raiz, reaccionA: url, emoji, escrito: new Date().toISOString() })
      emitir('mensajes:actualizado', raiz)
      alEscribir()
    },

    async reintentar(raiz, id) {
      await actual().cola.reintentar(id)
      emitir('mensajes:actualizado', raiz)
      alEscribir()
    },

    async descartar(raiz, id) {
      await actual().cola.quitar(id)
      emitir('mensajes:actualizado', raiz)
    },

    async leer(raiz) {
      const c = actual()
      const chat = await buscar(c, raiz)
      const ultimo = (await guardados(c, raiz)).at(-1)?.creado
      if (ultimo && (chat.ultimoLeido ?? '') < ultimo) await cambiarChat(c, raiz, { ultimoLeido: ultimo })
      alLeer(raiz)
    },

    async silenciar(raiz, silenciado) {
      const c = actual()
      await buscar(c, raiz)
      await cambiarChat(c, raiz, { silenciado: silenciado === true })
    },

    abierto(raiz) {
      abierto = typeof raiz === 'string' ? raiz : null
    },

    async agregar(raiz, para) {
      const c = actual()
      const chat = await buscar(c, raiz)
      if (chat.dueno !== c.yo) throw new MensajesError('Solo quien creó el chat puede agregar gente.')
      const nuevos = destinatarios(c, para).filter((w) => !chat.participantes.includes(w))
      if (!nuevos.length) return { chat, sinBuzon: [] }
      const { fetch } = await conectar(c)
      const { participantes } = await agregarParticipantes(chat, nuevos, { fetch })
      await cambiarChat(c, raiz, { participantes })
      return { chat: { ...chat, participantes }, sinBuzon: await avisarA(c, nuevos, invitacion(c, chat)) }
    },

    /** ¿Queda algo que no esté en el pod? */
    async pendiente(webId) {
      const c = de(webId)
      return (await c.lista.pendiente()) || (await c.cola.leer()).some((t) => !t.error)
    },

    /** ¿Hay mensajes que se perderían si se borrara la copia? Cuentan también los rechazados. */
    async sinEntregar(webId) {
      const c = de(webId)
      return (await c.lista.pendiente()) || (await c.cola.leer()).length > 0
    },

    olvidar: (webId) => void cuentas.delete(webId),

    async sincronizar(webId) {
      const c = de(webId)
      const pod = await conectar(c)
      let fallo = null
      await c.cola.procesar(pod).catch((err) => (fallo = err))
      if (await c.lista.sincronizar(pod)) emitir('mensajes:cambio', null)
      const chats = await chatsDe(c)
      silenciados = new Set(chats.filter((x) => x.silenciado).map((x) => x.raiz))
      setForeignChats(chats.map((x) => x.raiz))
      // Lo que otro equipo ya vio llegar y aquí todavía no está.
      for (const chat of chats) {
        const aqui = (await guardados(c, chat.raiz)).at(-1)?.creado ?? ''
        if (!chat.ultimo || chat.ultimo.creado <= aqui) continue
        await refrescar(c, chat.raiz, { pod })
          .then(() => emitir('mensajes:actualizado', chat.raiz))
          .catch((err) => (fallo ??= DEFINITIVOS.has(err.status) ? null : err))
      }
      if (fallo) throw fallo
    },

    /** Lo que llega por el buzón (services/buzon.ts). */
    buzon: {
      /** Una invitación ya verificada (el objeto está en el pod del actor). `true` = registrada. */
      async invitacion(objeto) {
        const raiz = raizDeCanal(objeto)
        if (!raiz) return false
        const c = actual()
        const chats = await chatsDe(c)
        if (esRaizConocida(chats, raiz)) return true
        if (chats.length >= MAX_CHATS) return false
        try {
          // El broker tiene que dejar leerlo antes de comprobar que de verdad me incluye.
          const pod = await conectar(c, [raiz])
          const datos = await leerChat(raiz, pod)
          if (!datos || !datos.participantes.includes(c.yo)) {
            await conectar(c)
            return true // no me incluye: invitación falsa, se descarta
          }
          await cambiarLista(c, (antes) => (esRaizConocida(antes, raiz) ? antes : [...antes, datos]))
          await refrescar(c, raiz)
          emitir('mensajes:actualizado', raiz)
          return true
        } catch {
          return false // aún no se puede leer; se reintenta en el siguiente sondeo
        }
      },
      /** Llegó algo a un chat conocido. */
      async mensaje(raiz) {
        const c = actual()
        if (!esRaizConocida(await chatsDe(c), raiz)) return true // de un chat que no está en mi lista: se descarta
        try {
          await refrescar(c, raiz)
          emitir('mensajes:actualizado', raiz)
          return true
        } catch {
          return false
        }
      },
      silenciados: () => silenciados,
      chatAbierto: () => abierto,
    },
  }
}
