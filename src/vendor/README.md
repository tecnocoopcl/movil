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

`calendario/renderer/CalendarioMovil.jsx` y `movil.css` son propios de este
proyecto: la vista del celular no existe en espacio.
