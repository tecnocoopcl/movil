import { useEffect, useMemo, useState } from 'react'
import { useBiblioteca } from '../vendor/musica/biblioteca/useBiblioteca.js'
import { aProyectos } from '../vendor/musica/catalogo/proyectos.js'
import { useCatalogo } from '../vendor/musica/catalogo/useCatalogo.js'
import { MusicaContext } from '../vendor/musica/contexto.js'
import { IconClose, IconPlus, IconSearch } from '../vendor/musica/player/icons.jsx'
import { usePlayer } from '../vendor/musica/player/usePlayer.js'
import { PlayerBar } from '../vendor/musica/PlayerBar.jsx'
import { Link, navegar, useRuta } from '../vendor/musica/ruta.jsx'
import { VideoModal } from '../vendor/musica/VideoModal.jsx'
import { Artista } from '../vendor/musica/vistas/Artista.jsx'
import { Biblioteca } from '../vendor/musica/vistas/Biblioteca.jsx'
import { Busqueda } from '../vendor/musica/vistas/Busqueda.jsx'
import { Inicio } from '../vendor/musica/vistas/Inicio.jsx'
import { Playlist } from '../vendor/musica/vistas/Playlist.jsx'
import '../vendor/musica/musica.css'
import './musica.css'

/**
 * Música en el celular: las vistas y el reproductor son los de la app música
 * (`src/vendor/musica/`); el marco es propio, con el buscador y dos pestañas
 * arriba en vez de la barra lateral. La sesión es la de espacio.
 *
 * App.jsx la deja montada, aunque no se vea, para que la música siga sonando
 * al pasar a otra app.
 */

const TEXTO_SYNC = {
  local: 'Guardado en este teléfono',
  cargando: 'Leyendo tu pod…',
  guardando: 'Guardando en tu pod…',
  sincronizada: 'Guardado en tu pod',
  conflicto: 'Se cargó la versión más nueva de tu pod',
  error: 'No se pudo sincronizar con tu pod',
}

function pistasDe(catalogo) {
  return catalogo.flatMap((proyecto) =>
    proyecto.canciones.map((cancion) => ({
      src: cancion.archivos[0].url,
      titulo: cancion.titulo,
      proyectoSlug: proyecto.slug,
      proyectoTitulo: proyecto.titulo,
      disco: proyecto.album || proyecto.sencillo,
      artistaSlug: proyecto.artistaSlug,
      portada: proyecto.portada,
      cuenta: proyecto.cuenta,
      discoSlug: proyecto.discoSlug,
      pistaSlug: cancion.slug,
    })),
  )
}

function artistasDe(artistas) {
  return artistas.map((a) => ({
    slug: a.slug,
    nombre: a.name,
    portada: a.albums?.[0]?.cover,
    lanzamientos: (a.albums || []).length,
  }))
}

function mensajeDe({ cargando, error }, vacio) {
  if (cargando) return 'Cargando música…'
  if (error) return 'No se pudo cargar la música. Intenta de nuevo en un rato.'
  if (vacio) return 'Aún no hay música publicada.'
  return null
}

export default function MusicaMovil({ session }) {
  const ruta = useRuta()
  const estado = useCatalogo()
  const catalogo = useMemo(() => aProyectos(estado.artistas), [estado.artistas])
  const artistas = useMemo(() => artistasDe(estado.artistas), [estado.artistas])
  const pistas = useMemo(() => pistasDe(catalogo), [catalogo])
  const tracksPorSrc = useMemo(() => new Map(pistas.map((t) => [t.src, t])), [pistas])
  const player = usePlayer(pistas)
  const biblioteca = useBiblioteca(session.webId)
  const [busqueda, setBusqueda] = useState('')
  const [video, setVideo] = useState(null)

  // Al navegar se deja la búsqueda.
  useEffect(() => setBusqueda(''), [ruta])

  const mensaje = mensajeDe(estado, catalogo.length === 0)
  const enBiblioteca = ruta.vista === 'biblioteca' || ruta.vista === 'playlist'

  function nuevaPlaylist() {
    navegar(`/playlist/${biblioteca.crearPlaylist(`Mi playlist #${biblioteca.playlists.length + 1}`)}`)
  }

  function contenido() {
    if (busqueda.trim()) return <Busqueda q={busqueda} artistas={artistas} catalogo={catalogo} />
    if (ruta.vista === 'playlist') return <Playlist key={ruta.id} id={ruta.id} />
    if (ruta.vista === 'biblioteca') {
      return (
        <>
          <button type="button" className="mmovil__nueva" onClick={nuevaPlaylist}>
            <IconPlus />
            Nueva playlist
          </button>
          <Biblioteca artistas={artistas} sesion={{ conectada: true }} />
          <p className={`sidebar-sync sidebar-sync--${biblioteca.sync}`} role="status">
            {TEXTO_SYNC[biblioteca.sync]}
          </p>
        </>
      )
    }
    if (ruta.vista === 'artista') {
      if (mensaje) return <p className="musica-estado">{mensaje}</p>
      const artista = artistas.find((a) => a.slug === ruta.slug)
      if (!artista) return <p className="musica-estado">No encontramos a este artista.</p>
      return (
        <Artista
          artista={artista}
          proyectos={catalogo.filter((p) => p.artistaSlug === artista.slug)}
          onVideo={(src, titulo) => setVideo({ src, titulo })}
        />
      )
    }
    return (
      <>
        {mensaje && <p className="musica-estado">{mensaje}</p>}
        <Inicio artistas={artistas} catalogo={catalogo} />
      </>
    )
  }

  return (
    <MusicaContext.Provider value={{ player, biblioteca, tracksPorSrc }}>
      <div className="musica-app">
        <div className="fondo" aria-hidden="true">
          <span className="fondo__mancha fondo__mancha--a" />
          <span className="fondo__mancha fondo__mancha--b" />
          <span className="fondo__mancha fondo__mancha--c" />
        </div>
        <header className="mmovil__cabecera">
          <form
            className="topbar-buscar"
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              // Cierra el teclado: los resultados ya están a la vista.
              document.activeElement?.blur()
            }}
          >
            <IconSearch />
            <input
              type="search"
              placeholder="Buscar canciones, álbumes o artistas"
              aria-label="Buscar"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            {busqueda && (
              <button type="button" className="topbar-buscar-limpiar" aria-label="Limpiar búsqueda" onClick={() => setBusqueda('')}>
                <IconClose />
              </button>
            )}
          </form>
          <nav className="mmovil__pestanas" aria-label="Música">
            <Link href="/" aria-current={enBiblioteca ? undefined : 'page'}>
              Principal
            </Link>
            <Link href="/biblioteca" aria-current={enBiblioteca ? 'page' : undefined}>
              Biblioteca
            </Link>
          </nav>
        </header>
        <div className="contenido">{contenido()}</div>
        <PlayerBar player={player} />
        {video && <VideoModal video={video.src} titulo={video.titulo} onClose={() => setVideo(null)} />}
      </div>
    </MusicaContext.Provider>
  )
}
