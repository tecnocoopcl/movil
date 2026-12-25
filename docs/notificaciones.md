# Notificaciones del calendario (plan, sin implementar)

**Estado:** en pausa desde el 24-12-2026. No hay nada hecho.

## Por qué no basta con la app

Con la app cerrada, el teléfono no deja que una PWA se despierte sola a una
hora. El aviso tiene que mandarlo un servidor (Web Push) y lo muestra el
service worker. Sin servidor solo se puede avisar con la app abierta. En iPhone
funciona con la app agregada a la pantalla de inicio (iOS 16.4 o posterior).

## Qué habría que hacer

1. **En movil:** un botón «Activar avisos» en Cuenta, que pide permiso y crea la
   suscripción; en `public/sw.js`, mostrar el aviso y abrir el evento al tocarlo.
2. **En la API** (`tecno-cooperativa-backend`): un módulo que guarda las
   suscripciones, verificando la sesión Solid como el encuestador, y manda los
   avisos a su hora. Necesita claves VAPID como secreto y sumar
   `https://movil.tecnocooperativa.cl` a `ALLOWED_ORIGINS`.

## Por decidir: cómo se entera la API de los eventos

- **Lee el calendario del pod** con identidad propia y permiso de solo lectura.
  Avisa también de lo creado en el escritorio, pero la API puede leer el
  calendario de quien active los avisos, y hay que certificarla en medio.
- **El celular le manda los próximos avisos** al abrirse. Más simple y sin
  acceso al pod, pero lo cambiado en el escritorio no se avisa bien hasta volver
  a abrir la app en el celular.
