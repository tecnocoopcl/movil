import { RSS_URL } from './api.js'
import { ProveedorReproductor } from './Reproductor.jsx'
import { Link, useRuta } from './ruta.jsx'
import { Autor } from './vistas/Autor.jsx'
import { Buscar } from './vistas/Buscar.jsx'
import { Inicio } from './vistas/Inicio.jsx'
import { NoEncontrada } from './vistas/Estados.jsx'
import { Pieza } from './vistas/Pieza.jsx'
import { Serie } from './vistas/Serie.jsx'
import './index.css'

/**
 * Audioteca de tecnocooperativa. El contenido no vive aquí: cada socio
 * lo publica desde Estudio (espacio) en su pod, y tecno-cooperativa-backend
 * lo indexa. Esta app solo lee esa API.
 *
 * Pensada para pantallas de tinta: negro sobre blanco, nada que se anime,
 * páginas numeradas en vez de scroll infinito.
 */
export default function App({ ubicacion }) {
  const ruta = useRuta(ubicacion)

  return (
    <div className="audioteca">
      <ProveedorReproductor>
        <a className="saltar" href="#contenido">Saltar al contenido</a>
        <header className="barra">
          <div className="marca-bloque">
            <Link className="marca" href="/" aria-label="AUDIOTECA, inicio" aria-current={ruta.vista === 'inicio' ? 'page' : undefined}>
              AUDIOTECA
            </Link>
            <p className="marca-leyenda">
              Una plataforma{' '}
              <a href="https://tecnocooperativa.cl" target="_blank" rel="noopener">
                tecnocooperativa
              </a>
            </p>
          </div>
          <nav aria-label="Navegación principal">
            <Link href="/buscar" aria-current={ruta.vista === 'buscar' ? 'page' : undefined}>Buscar</Link>
            <a href={RSS_URL}>Seguir por RSS</a>
          </nav>
        </header>
        <div id="contenido" className="audioteca__contenido">
          <Vista ruta={ruta} />
        </div>
        <footer className="pie">
          <p>Audios de los socios de tecnocooperativa. Cada uno vive en el pod de quien lo hizo; aquí solo se leen.</p>
          <p>
            Escúchalos sin conexión en tu app de podcasts: <a href={RSS_URL}>feed RSS</a>.
          </p>
        </footer>
      </ProveedorReproductor>
    </div>
  )
}

function Vista({ ruta }) {
  switch (ruta.vista) {
    case 'inicio':
      return <Inicio />
    case 'buscar':
      return <Buscar key={ruta.q} q={ruta.q} pagina={ruta.pagina} />
    case 'autor':
      return <Autor ruta={ruta} cuenta={ruta.cuenta} />
    case 'serie':
      return <Serie ruta={ruta} cuenta={ruta.cuenta} slug={ruta.serie} />
    case 'pieza':
      return <Pieza ruta={ruta} cuenta={ruta.cuenta} serie={ruta.serie} slug={ruta.pieza} />
    default:
      return <NoEncontrada />
  }
}
