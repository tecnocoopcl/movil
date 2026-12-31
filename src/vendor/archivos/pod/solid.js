// Las dos formas de pedir que usa pod/archivos.js. Reemplaza al pod/solid.js
// de archivos, que trae login propio: aquí la sesión es la de espacio móvil.
export { fetchArchivos as podFetch } from '../../../host.js'

/** `fetch` sin sesión, para perfiles ajenos (son públicos). */
export const fetchPublico = (input, init) => window.fetch(input, init)
