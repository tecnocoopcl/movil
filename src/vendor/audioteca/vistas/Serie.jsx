import { duracion, fecha } from '../formato.js'
import { Link } from '../ruta.jsx'
import { Ubicacion } from '../Ubicacion.jsx'
import { usarApi } from '../usarApi.js'
import { apiSerie } from '../datos.js'
import { Cargando, Fallo, useTitulo } from './Estados.jsx'
import { BotonEscuchar } from '../BotonEscuchar.jsx'
import { useReproductor } from '../Reproductor.jsx'
import { colaDeSerie } from '../serie.js'
import { claveDePieza, textoDeEscuchas } from '../escuchas.js'
import { usarEscuchas } from '../usarEscuchas.js'

export function Serie({ ruta, cuenta, slug }) {
  const serie = usarApi(apiSerie(cuenta, slug))
  const reproductor = useReproductor()
  const plays = usarEscuchas(cuenta)
  useTitulo(serie.datos?.title)

  if (serie.cargando) return <Cargando />
  if (serie.error) return <Fallo {...serie} />
  const s = serie.datos
  const cola = colaDeSerie(s, cuenta)

  return (
    <>
      <Ubicacion ruta={ruta} />
      <h1>{s.title}</h1>
      <p className="meta">
        Una serie de <Link href={`/${cuenta}`}>{cuenta}</Link>
      </p>
      {s.cover && <img className="portada" src={s.cover} alt="" />}
      {s.description && <p>{s.description}</p>}
      {cola.length > 0 && (
        <div className="acciones">
          <button className="principal" type="button" onClick={() => reproductor.escuchar(cola[0], cola)}>
            Reproducir serie desde el comienzo
          </button>
          <span className="ayuda">Las piezas continuarán automáticamente.</span>
        </div>
      )}
      <h2>Piezas</h2>
      <ul className="lista">
        {cola.map((p) => (
          <li key={p.slug}>
            <div className="fila-pieza">
              <Link className="titulo" href={`/${cuenta}/${s.slug}/${p.slug}`}>
                {p.title}
              </Link>
              <BotonEscuchar pieza={p} cola={cola} />
            </div>
            <p className="meta">
              {[
                reproductor.fueEscuchada(p) && '✓ escuchada',
                duracion(p.duration),
                p.tags.join(', '),
                fecha(p.date),
                textoDeEscuchas(plays[claveDePieza(p)]),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        ))}
      </ul>
    </>
  )
}
