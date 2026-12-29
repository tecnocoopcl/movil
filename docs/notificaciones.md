# Avisos del calendario

Cómo funcionan y por qué: ADR-052 de espacio.

| Dónde | Qué |
|---|---|
| `src/Avisos.jsx` | Activar y desactivar, en Cuenta |
| `src/avisos.js` | Suscripción de este teléfono y registro en la API |
| `src/permiso.js` | Lectura del calendario para la API, en el pod |
| `public/sw.js` | Muestra el aviso y abre el evento al tocarlo |
| `calendario.go`, `webpush.go` (`tecno-cooperativa-backend`) | Lee los calendarios y manda los avisos |

## Ponerlo en marcha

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

## Probar

El service worker solo existe en el build. El aviso real hay que probarlo en un
teléfono, con la app publicada.
