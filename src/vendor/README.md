# Código copiado de espacio

Como la SDK en notas y por-hacer: mientras no haya un registro privado de
npm, lo que se comparte con [espacio](https://github.com/tecnocoopcl/espacio)
se copia aquí. No se edita a mano salvo los imports; se vuelve a copiar desde
espacio (rama `release/3.0.0-beta`).

| Aquí | En espacio |
|---|---|
| `calendario/main/` (`servicio.js`, `operations.js`, `json.js`) | `packages/calendario/src/main/` |
| `calendario/shared/` | `packages/calendario/src/shared/` |
| `calendario/renderer/` (diálogos, `MiniMes`, `acciones.js`, `calendario.css`) | `packages/calendario/src/renderer/` |
| `solid-core/` (`errors`, `url`, `json`, `cooperativa`) | `packages/solid-core/src/` |
| `espacio-sdk/tema.css` | `packages/sdk/src/tema.css` |

`calendario/renderer/CalendarioMovil.jsx` y `movil.css` son propios de este
proyecto: la vista del celular no existe en espacio.
