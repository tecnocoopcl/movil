# Avisos con la app cerrada

Del calendario y de Mensajes. Cada uno tiene su switch en Cuenta › Notificaciones, y los manda la
API de la cooperativa por Web Push. Los del calendario están en el ADR-052 de
espacio.

| Dónde | Qué |
|---|---|
| `src/Avisos.jsx` | Notificaciones, en Cuenta: un switch por app |
| `src/avisos.js` | Suscripción de este teléfono (una para los dos) y registro en la API |
| `src/permiso.js` | Lectura del calendario para la API, en el pod |
| `public/sw.js` | Muestra el aviso y abre el evento o el chat al tocarlo |
| `public/aviso.png` | La silueta de la barra de estado de Android: blanca, con fondo transparente |
| `calendario.go`, `mensajes_avisos.go`, `webpush.go` (`tecno-cooperativa-backend`) | Deciden a quién avisar y mandan |
| `avisos.js` (`pods`) | Le cuenta a la API que algo llegó a un buzón |

## Mensajes

Quien escribe deja una notificación en el buzón de los demás. El servidor de pods,
al aceptarla, le dice a la API a qué pod llegó, de quién y de qué chat, y la API
avisa al instante. No se lee ningún pod ni hay que dar permisos: releer los
buzones cada tantos minutos, como el calendario, es lento para un chat, y ahí va
un resumen de cada mensaje.

- **La API** sabe quién le escribe a quien activó los avisos y cuándo, y guarda
  sus chats silenciados. No recibe el texto.
- **El servicio de push** (Google, Apple, Mozilla, Microsoft) sabe que hubo un
  aviso, no qué dice: va cifrado para ese teléfono.
- Quién escribió sale de la sesión con que dejó la notificación, no de lo que la
  notificación diga.

Límites: silenciar en el escritorio llega al teléfono la próxima vez que se abra
la app. Si la API está caída, ese aviso se pierde; el mensaje no. En iPhone hace
falta iOS 16.4 y la app en la pantalla de inicio.

## Ponerlo en marcha

Calendario:

1. **API**: desplegar `tecno-cooperativa-backend`. Hasta terminar el paso 3
   responde 503 en `/calendario/avisos`; lo demás sigue igual.
2. **medio**, en Aplicaciones: proponer `calendario` con el servicio `api`, y
   certificarla con la carpeta `Aplicaciones/calendario/data/` y el modo `Read`
   (el que viene puesto es `Append`). medio deja la credencial en los secretos.
3. **Clave VAPID**: generarla y guardarla en los secretos de `api` como
   `CALENDARIO_VAPID`. Si se cambia después, cada teléfono se suscribe de nuevo
   solo al abrir la app.

   ```bash
   node -e "console.log(require('crypto').generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'}).d)"
   ```

4. **movil**: desplegar.

Mensajes (usa la misma clave VAPID):

1. Generar una clave y guardarla en medio con el mismo valor en dos servicios:
   `MENSAJES_CLAVE` en `api` y `AVISOS_CLAVE` en `pods`.

   ```bash
   openssl rand -base64 32
   ```

2. Desplegar `tecno-cooperativa-backend`, después `pods` y al final `movil`.
   Desplegar `pods` lo reinicia: hay un corte breve para todos.

## Probar

El service worker solo existe en el build. El aviso real hay que probarlo en un
teléfono, con la app publicada.
