import { Link, conPrefijo, esClicSimple } from './ruta.jsx'
import { volverA } from './volver.js'

/**
 * La línea sobre el título de cada autor, serie y pieza. Dos cosas distintas:
 * «← Volver a…» sube un nivel (ver volver.js) y las migas dicen dónde se está,
 * de lo general a lo específico. `migas`: [{ href, texto }], sin la portada (a
 * ella lleva la marca) ni la página actual, que es el título.
 */
export function Ubicacion({ ruta, migas = [] }) {
  const destino = volverA(ruta)
  return (
    <div className="ubicacion">
      {destino && (
        <Regreso href={destino.href} desde={ruta.desde}>
          <span aria-hidden="true">← </span>
          {destino.texto}
        </Regreso>
      )}
      {migas.length > 0 && (
        <nav aria-label="Ubicación">
          <ol className="migas">
            {migas.map((m) => (
              <li key={m.href}>
                <Regreso href={m.href} desde={ruta.desde}>{m.texto}</Regreso>
              </li>
            ))}
          </ol>
        </nav>
      )}
    </div>
  )
}

/** Si el enlace lleva a la página anterior, retrocede de verdad: la lista queda donde estaba. */
function Regreso({ href, desde, children }) {
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (desde !== conPrefijo(href) || !esClicSimple(e)) return
        e.preventDefault()
        window.history.back()
      }}
    >
      {children}
    </Link>
  )
}
