import { useEffect, useState } from 'react';

// Router mínimo, sin dependencias. Navegar con pushState y no con recargas
// importa en un reproductor: una recarga corta la canción que suena.
//
//   /                  portada
//   /artista/<slug>    página de un artista
//   /biblioteca        playlists y artistas favoritos
//   /playlist/<id>     una playlist
//
// En móvil todas van bajo /musica: los enlaces se escriben sin el prefijo y
// se agrega al navegar. Fuera de /musica la ruta es null.
const PREFIJO = '/musica';

export function conPrefijo(href) {
  return href === '/' ? PREFIJO : PREFIJO + href;
}

export function parseRuta(pathname) {
  const [app, seccion, param] = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (app !== 'musica') return null;
  if (seccion === 'artista' && param) return { vista: 'artista', slug: param };
  if (seccion === 'playlist' && param) return { vista: 'playlist', id: param };
  if (seccion === 'biblioteca') return { vista: 'biblioteca' };
  return { vista: 'inicio' };
}

export function navegar(href) {
  const destino = conPrefijo(href);
  // A la misma dirección no se suma historial, pero sí se avisa: así tocar
  // «Principal» o el ícono de la app deja la búsqueda y vuelve arriba.
  if (destino !== window.location.pathname + window.location.hash) window.history.pushState(null, '', destino);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function useRuta() {
  const [ruta, setRuta] = useState(() => parseRuta(window.location.pathname) ?? { vista: 'inicio' });

  useEffect(() => {
    function onPop() {
      const nueva = parseRuta(window.location.pathname);
      // Se está viendo otra app: Música sigue montada, y no hay nada que mostrar.
      if (!nueva) return;
      setRuta(nueva);
      const id = window.location.hash.slice(1);
      // Espera al render de la vista nueva antes de buscar el ancla.
      requestAnimationFrame(() => {
        const destino = id && document.getElementById(decodeURIComponent(id));
        if (destino) destino.scrollIntoView({ behavior: 'smooth' });
        else document.querySelector('.musica-app .contenido')?.scrollTo(0, 0);
      });
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return ruta;
}

// <a> que navega sin recargar. Ctrl/Cmd+clic y clic central siguen abriendo
// una pestaña nueva, como cualquier enlace.
export function Link({ href, onClick, ...props }) {
  function handleClick(e) {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navegar(href);
  }
  return <a href={conPrefijo(href)} onClick={handleClick} {...props} />;
}
