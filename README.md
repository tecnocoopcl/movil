# movil

espacio en el celular: una PWA instalable en
[movil.tecnocooperativa.cl](https://movil.tecnocooperativa.cl). Los datos viven
en el pod del socio, los mismos que ve espacio en el escritorio.

Trae:

- **Calendario**: `Aplicaciones/calendario/`, el mismo formato que espacio. Avisa
  de los eventos con la app cerrada (`docs/notificaciones.md`).
- **Mensajes**: los chats con otros socios, los mismos que en espacio
  (`Aplicaciones/mensajes/`, en el pod de quien crea cada chat). Se guardan
  también en el teléfono: lo que se escribe sin conexión sale al volver. Con la
  app cerrada llega un aviso, si se activa en Cuenta (`docs/notificaciones.md`).
  No incluye LoRa, que necesita la placa conectada al computador.
- **Contactos**: la libreta de espacio (`Aplicaciones/contactos/contactos.json`),
  que Mensajes usa para sugerir a quién escribir. Queda una copia en el teléfono
  para consultarla sin conexión; los cambios necesitan conexión.
- **Notas**: las notas Markdown de `Documentos/`, las mismas que la app de
  notas y escribir. Se abren para leer (con `[[enlaces]]`) y se editan con un
  toque; cada cambio queda como borrador en el teléfono y se sube al pod a los
  pocos segundos, al volver a la lista o al salir de la app.
- **Archivos**: todo el pod, los favoritos y lo compartido con otros socios.
  Sube, baja, renombra, borra y muestra Markdown, tablas, imágenes, PDF, audio
  y video. Los favoritos y lo compartido son los mismos que en el escritorio
  (`Aplicaciones/archivos/` e `inbox/`).
- **Audioteca** y **Música**: los audios y la música que publican los socios.
  Las playlists y los artistas favoritos se guardan en
  `Aplicaciones/musica/biblioteca.json`, el mismo archivo que usa la app de
  música. La música sigue sonando al pasar a otra app.

Las apps siguientes se suman en `APPS` de `src/App.jsx`.

## Instalar en el teléfono

- **iPhone**: abrir en Safari › Compartir › *Agregar a pantalla de inicio*.
- **Android**: abrir en Chrome › menú › *Instalar app*.

## Login

Cliente web normal contra `pods.tecnocooperativa.cl`: la app
hace el registro dinámico con redirect `https` a esta misma página (en
desarrollo, `http://localhost:5180/`). Los
tokens y DPoP usan las piezas de Inrupt (`oidc-client-ext`).

El token de acceso dura una hora. La llave para renovarlo se guarda en el
teléfono (`src/llave.js`) y se usa por detrás, al abrir la app o cuando hace
falta (`src/sesion.js`). Los plazos los pone el servidor de pods: la llave dura un
día sin uso; después la sesión se recupera pasando por el servidor sin preguntar
nada, y a los 14 días de haber entrado hay que hacer login otra vez.

Cada app recibe un `fetch` acotado a su carpeta del pod (`src/host.js`), salvo
Archivos, que llega a todo el servidor de pods, y a nada fuera de él. Mensajes
llega además a los chats ajenos en que participa el socio (leer y anexar) y a
los buzones. Como
no hay un proceso aparte que guarde el token, ese límite protege de errores de
la app, no de código hostil en la página.

## Desarrollo

```bash
npm install
npm run dev
```

El service worker (`public/sw.js`) solo se registra en el build: guarda la app
para abrir sin conexión, no los datos del pod. Los chats van aparte, en
IndexedDB (`src/mensajes/disco.js`), y la copia de los contactos, en
localStorage; ambos se borran al salir de la cuenta.

## Deploy

Push a `main` → GitHub Pages (`.github/workflows/deploy.yml`), con el dominio
`movil.tecnocooperativa.cl` configurado en el repo.

Código compartido con espacio: ver `src/vendor/README.md`.
