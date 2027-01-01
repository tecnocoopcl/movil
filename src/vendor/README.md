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
| `solid-core/` (`errors`, `url`, `json`, `cooperativa`, `ldn`) | `packages/solid-core/src/` |
| `espacio-sdk/tema.css` | `packages/sdk/src/tema.css` |
| `../iconos/` (íconos de las apps) | `apps/shell/src/icons/` |

| `notas/sincronia.js`, `borradores.js`, `wikilinks.js` | notas: `src/notas/` |
| `notas/vault.js` | notas: `src/pod/vault.js`, con el `fetch` inyectado y sin la copia local de espacio (en el celular no existe) |
| `../notas/vivo.js` y sus estilos en `notas.css` | notas: `src/componentes/vivo.js` y `src/notas.css`. Enlaces y casillas responden al `click`, no al apoyar el dedo |
| `musica/` | música: `src/`, sin lo que en el celular reemplaza `src/musica/` (`App`, `Sidebar`, `TopBar`) ni el login |
| `mensajes/main/` (`servicio`, `operations`, `rdf`), `mensajes/shared/index.js`, `mensajes/renderer/formato.js` | `packages/mensajes/src/` |
| `almacen/index.js` | `packages/almacen/src/` |
| `contactos/shared/`, `contactos/main/libreta.js` | `packages/contactos/src/` (`randomUUID`, de `almacen/nodo.js`) |
| `archivos/vendor/espacio/` | `packages/archivos/src/{shared,main}/` y `solid-core/src/paths.js`; `csv.js`, de hojas. Con los imports de `archivos/scripts/vendor.sh` |
| `archivos/componentes/`, `archivos/pod/` | archivos: `src/`, sin lo que reemplaza `src/archivos/` (`App`, `ArchivosView`, `Sidebar`, `ruta`) ni el login |

En `archivos/` cambian, además:

- `pod/solid.js`: propio, con la sesión de móvil (`fetchArchivos` en `src/host.js`).
- `pod/archivos.js`: subir no pisa un archivo que apareció después de listar;
  `bajar` entrega el archivo en vez de descargarlo; y sigue a espacio en que los
  socios se buscan en `id.tecnocooperativa.cl`.
- `componentes/Viewer.jsx`: el PDF lo dibuja `src/archivos/Pdf.jsx`, y una nota
  se abre en la app Notas de aquí.
- `componentes/ShareDialog.jsx`: los nombres salen de `solid-core`, y el aviso
  de «ya lo ve» se borra al cambiar otra cosa.
- `componentes/resultado.js`: del error muestra solo la primera línea.
- `archivos.css`: solo el visor y compartir; `vite.config.js` lo acota a
  `.archivos-movil`.

En `mensajes/` y `almacen/` cambian solo los imports y lo que venía de Node:
`almacen/nodo.js` (propio) da `randomUUID` e `isDeepStrictEqual`, y el historial
de cada chat se guarda con su URL en vez de un hash. Se copiaron el 2026-12-31
con los cambios de espacio que estaban sin commitear (ADR-054, después de la
3.0.0-beta.23). La vista, el buzón y la sincronización son de `src/mensajes/`.
Sus pruebas están en espacio.

Responder y reaccionar a mensajes se hizo aquí primero y **falta llevarlo a
espacio**; volver a copiar sin eso lo borra. En `rdf.js`, `operations.js` y
`servicio.js` son `respuestaA` (`sioc:reply_of`) y `reaccionA` (`schema:Action`,
como en Solid Chat); en `shared/index.js`, `esMensajeDe`, `conCitas`, `esEmoji`,
`conReacciones` y el filtro de reacciones en `mensajesVisibles`.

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
