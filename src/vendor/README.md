# Código copiado de espacio

Como la SDK en notas y por-hacer: mientras no haya un registro privado de
npm, lo que se comparte con [espacio](https://github.com/tecnocoopcl/espacio)
y con [notas](https://github.com/tecnocoopcl/notas) se copia aquí. No se edita
a mano salvo los imports (y lo anotado abajo); se vuelve a copiar desde
espacio (rama `release/3.0.0-beta`) o desde notas (`main`).

| Aquí | En espacio |
|---|---|
| `calendario/main/` (`servicio.js`, `operations.js`, `json.js`) | `packages/calendario/src/main/` |
| `calendario/shared/` | `packages/calendario/src/shared/` |
| `calendario/renderer/` (diálogos, `MiniMes`, `VistaSemana`, `acciones.js`, `calendario.css`) | `packages/calendario/src/renderer/` |
| `solid-core/` (`errors`, `url`, `json`, `cooperativa`) | `packages/solid-core/src/` |
| `espacio-sdk/tema.css` | `packages/sdk/src/tema.css` |
| `../iconos/` (íconos de las apps) | `apps/shell/src/icons/` |

| `notas/sincronia.js`, `borradores.js`, `wikilinks.js` | notas: `src/notas/` |
| `notas/vault.js` | notas: `src/pod/vault.js`, con el `fetch` inyectado y sin la copia local de espacio (en el celular no existe) |
| `musica/` | música: `src/`, sin lo que en el celular reemplaza `src/musica/` (`App`, `Sidebar`, `TopBar`) ni el login |

En `musica/` cambian, además:

- `pod/solid.js`: propio, con la sesión de móvil (`contextoMusica` en `src/host.js`).
- `ruta.jsx`: las direcciones van bajo `/musica`, y el desplazamiento es el del
  panel, no el de la ventana.
- `player/usePlayer.js`: no mide la duración de cada pista del catálogo, se
  pausa si suena otra app y suelta los controles de la pantalla bloqueada.
- `biblioteca/useBiblioteca.js`: la copia local va por cuenta.
- `zipDownload.js`: `jszip` se baja solo al pedir un zip.
- `musica.css`: sin importar el tema; `vite.config.js` lo acota a `.musica-app`.

`calendario/renderer/CalendarioMovil.jsx` y `movil.css` son propios de este
proyecto: la vista del celular no existe en espacio.
