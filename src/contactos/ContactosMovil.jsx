import { useCallback, useEffect, useState } from 'react'
import { buscarContactos } from '../vendor/contactos/shared/index.js'
import { nombreCorto } from '../vendor/solid-core/cooperativa.js'
import { irA, leerRuta, volver } from './ruta.js'
import { libretaDe, ultimaCopia } from './servicio.js'
import './contactos.css'

/**
 * Contactos en el celular: la misma libreta que en espacio, una pantalla a la
 * vez. Los nodos LoRa se ven y se editan, aunque aquí no se usen: son parte del
 * contacto y sirven en el escritorio.
 */

const lineas = (texto) => texto.split('\n').map((l) => l.trim()).filter(Boolean)

export default function ContactosMovil({ session }) {
  const yo = session.webId
  const [ruta, setRuta] = useState(() => leerRuta() ?? { vista: 'lista' })
  const [contactos, setContactos] = useState(() => ultimaCopia(yo))
  const [alDia, setAlDia] = useState(false) // ya respondió el pod, o no se pudo
  const [copia, setCopia] = useState(false)
  const [error, setError] = useState(null)
  const [busca, setBusca] = useState('')

  const cargar = useCallback(async () => {
    try {
      const r = await libretaDe(yo).lista()
      setContactos(r.contactos)
      setCopia(r.copia)
      setError(null)
    } catch (err) {
      setError(err.message)
    }
    setAlDia(true)
  }, [yo])

  // También al volver a la app: pudo cambiar en el escritorio.
  useEffect(() => {
    const alVer = () => document.visibilityState === 'visible' && void cargar()
    alVer()
    document.addEventListener('visibilitychange', alVer)
    return () => document.removeEventListener('visibilitychange', alVer)
  }, [cargar])

  useEffect(() => {
    const alCambiar = () => {
      const nueva = leerRuta()
      if (nueva) setRuta(nueva)
    }
    window.addEventListener('popstate', alCambiar)
    return () => window.removeEventListener('popstate', alCambiar)
  }, [])

  if (ruta.vista === 'nuevo') {
    return (
      <Formulario
        yo={yo}
        onGuardado={async (id) => {
          await cargar()
          irA({ vista: 'ficha', id }, { reemplazar: true })
        }}
      />
    )
  }

  if (ruta.vista !== 'lista') {
    const contacto = contactos?.find((c) => c.id === ruta.id)
    const aLaFicha = () => volver({ vista: 'ficha', id: ruta.id })
    if (contacto && ruta.vista === 'editar') {
      return (
        <Formulario
          key={contacto.id}
          yo={yo}
          contacto={contacto}
          onGuardado={async () => {
            await cargar()
            aLaFicha()
          }}
          onVolver={aLaFicha}
        />
      )
    }
    if (contacto) {
      return (
        <Ficha
          key={contacto.id}
          yo={yo}
          contacto={contacto}
          onBorrado={() => {
            setContactos((cs) => cs.filter((c) => c.id !== contacto.id))
            volver()
            void cargar()
          }}
        />
      )
    }
    return (
      <div className="ctc">
        <Cabecera titulo="Contacto" onVolver={() => volver()} />
        <p className="ctc__nada">{alDia ? (error ?? 'Ese contacto ya no existe.') : 'Abriendo tus contactos…'}</p>
      </div>
    )
  }

  const visibles = buscarContactos(contactos ?? [], busca)
  return (
    <div className="ctc">
      <header className="ctc__cabecera">
        <h1 className="ctc__titulo ctc__titulo--lista">Contactos</h1>
      </header>
      {contactos?.length > 0 && (
        <div className="ctc__buscar">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar contactos"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
      )}
      {copia && (
        <p className="ctc__aviso" role="status">
          No se pudo conectar con tu pod. Se muestra lo guardado en este teléfono.
        </p>
      )}
      {error && (
        <p className="ctc__error ctc__error--barra" role="alert">
          {error}
        </p>
      )}
      <div className="ctc__lista">
        <ul>
          {visibles.map((c) => {
            const direccion = [...c.webIds.map(nombreCorto), ...c.lora][0]
            return (
              <li key={c.id}>
                <button className="ctc__fila" onClick={() => irA({ vista: 'ficha', id: c.id })}>
                  <span className="ctc__inicial" aria-hidden>
                    {c.nombre.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="ctc__fila-texto">
                    <strong>{c.nombre}</strong>
                    {(c.propio || direccion) && <small>{c.propio ? 'Soy yo' : direccion}</small>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {!contactos && !error && <p className="ctc__nada">Abriendo tus contactos…</p>}
        {contactos && visibles.length === 0 && (
          <p className="ctc__nada">{contactos.length ? 'Nadie coincide.' : 'Aún no tienes contactos. Toca + para agregar a alguien.'}</p>
        )}
      </div>
      <button className="ctc__crear" onClick={() => irA({ vista: 'nuevo' })} aria-label="Nuevo contacto">
        +
      </button>
    </div>
  )
}

function Cabecera({ titulo, onVolver, children }) {
  return (
    <header className="ctc__cabecera">
      <button className="ctc__btn" onClick={onVolver} aria-label="Volver">
        ‹
      </button>
      <h1 className="ctc__titulo">{titulo}</h1>
      {children}
    </header>
  )
}

/* ─────────────── Un contacto ─────────────── */

function Direccion({ valor, etiqueta, onError }) {
  const [copiado, setCopiado] = useState(false)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(valor)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1500)
    } catch {
      onError('No se pudo copiar. Mantén apretada la dirección para seleccionarla.')
    }
  }
  return (
    <li className="ctc__direccion">
      <span>
        {etiqueta !== valor && <strong>{etiqueta}</strong>}
        <small>{valor}</small>
      </span>
      <button className="ctc__neutro" onClick={() => void copiar()} aria-label={`Copiar ${valor}`}>
        {copiado ? 'Copiado' : 'Copiar'}
      </button>
    </li>
  )
}

function Ficha({ yo, contacto, onBorrado }) {
  const [confirmando, setConfirmando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(null)

  const borrar = async () => {
    setOcupado(true)
    setError(null)
    try {
      await libretaDe(yo).borrar(contacto.id)
      onBorrado()
    } catch (err) {
      setError(err.message)
      setOcupado(false)
    }
  }

  return (
    <div className="ctc">
      <Cabecera titulo={contacto.nombre} onVolver={() => volver()}>
        <button className="ctc__btn ctc__btn--texto" onClick={() => irA({ vista: 'editar', id: contacto.id })}>
          Editar
        </button>
      </Cabecera>
      <div className="ctc__cuerpo">
        {contacto.propio && <p className="ctc__nota">Soy yo</p>}
        {contacto.webIds.length > 0 && (
          <section>
            <h2>WebIDs</h2>
            <ul>
              {contacto.webIds.map((w) => (
                <Direccion key={w} valor={w} etiqueta={nombreCorto(w)} onError={setError} />
              ))}
            </ul>
          </section>
        )}
        {contacto.lora.length > 0 && (
          <section>
            <h2>Nodos LoRa</h2>
            <ul>
              {contacto.lora.map((n) => (
                <Direccion key={n} valor={n} etiqueta={n} onError={setError} />
              ))}
            </ul>
          </section>
        )}
        {contacto.nota && (
          <section>
            <h2>Nota</h2>
            <p className="ctc__texto">{contacto.nota}</p>
          </section>
        )}
        {error && (
          <p className="ctc__error" role="alert">
            {error}
          </p>
        )}
        {confirmando ? (
          <div className="ctc__acciones">
            <button className="ctc__peligro" disabled={ocupado} onClick={() => void borrar()}>
              {ocupado ? 'Borrando…' : `Borrar a ${contacto.nombre}`}
            </button>
            <button className="ctc__neutro" disabled={ocupado} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button className="ctc__borrar" onClick={() => setConfirmando(true)}>
            Borrar contacto
          </button>
        )}
      </div>
    </div>
  )
}

/* ─────────────── Agregar y editar ─────────────── */

const SIN_CORRECTOR = { autoCapitalize: 'none', autoCorrect: 'off', autoComplete: 'off', spellCheck: false }

function Formulario({ yo, contacto, onGuardado, onVolver = () => volver() }) {
  const [nombre, setNombre] = useState(contacto?.nombre ?? '')
  const [propio, setPropio] = useState(contacto?.propio ?? false)
  const [webIds, setWebIds] = useState((contacto?.webIds ?? []).join('\n'))
  const [lora, setLora] = useState((contacto?.lora ?? []).join('\n'))
  const [nota, setNota] = useState(contacto?.nota ?? '')
  const [error, setError] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  const guardar = async (e) => {
    e.preventDefault()
    setOcupado(true)
    setError(null)
    try {
      const { id } = await libretaDe(yo).guardar(contacto?.id ?? null, { nombre, propio, webIds: lineas(webIds), lora: lineas(lora), nota })
      await onGuardado(id)
    } catch (err) {
      setError(err.message)
      setOcupado(false)
    }
  }

  return (
    <div className="ctc">
      <Cabecera titulo={contacto ? 'Editar contacto' : 'Nuevo contacto'} onVolver={onVolver} />
      <form className="ctc__cuerpo" onSubmit={(e) => void guardar(e)}>
        <label className="ctc__campo">
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} autoComplete="off" autoFocus={!contacto} />
        </label>
        <label className="ctc__campo">
          WebIDs
          <textarea value={webIds} onChange={(e) => setWebIds(e.target.value)} rows={2} placeholder="Usuario de la cooperativa o WebID, uno por línea" {...SIN_CORRECTOR} />
        </label>
        <label className="ctc__campo">
          Nodos LoRa
          <textarea value={lora} onChange={(e) => setLora(e.target.value)} rows={1} placeholder="!980f13d4, uno por línea" {...SIN_CORRECTOR} />
        </label>
        <label className="ctc__campo">
          Nota
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={2000} />
        </label>
        <label className="ctc__propio">
          <input type="checkbox" checked={propio} onChange={(e) => setPropio(e.target.checked)} />
          Soy yo
        </label>
        {error && (
          <p className="ctc__error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="ctc__primario" disabled={ocupado || !nombre.trim()}>
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
    </div>
  )
}
