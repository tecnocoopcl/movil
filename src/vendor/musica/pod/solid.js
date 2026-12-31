import { contextoMusica } from '../../../host.js';

// La biblioteca en el pod, con la sesión de espacio móvil. Reemplaza al
// pod/solid.js de música, que trae login propio y la conexión con el
// escritorio: aquí no hace falta ninguno de los dos.

export async function confirmar(message) {
  return window.confirm(message);
}

export async function bibliotecaUrl() {
  const { app, vieja, fetch } = await contextoMusica();
  const nueva = `${app}biblioteca.json`;
  await migrarBiblioteca(`${vieja}biblioteca.json`, nueva, fetch);
  return nueva;
}

// Copia la biblioteca de la carpeta vieja a la nueva, una vez. Copia y no
// mueve, y nunca pisa la nueva si ya existe (If-None-Match).
async function migrarBiblioteca(vieja, nueva, fetch) {
  try {
    if ((await fetch(nueva, { method: 'HEAD', cache: 'no-store' })).ok) return;
    const res = await fetch(vieja, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) return;
    await fetch(nueva, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' },
      body: await res.text(),
    });
  } catch (err) {
    console.warn(`No se pudo copiar la biblioteca a la carpeta nueva: ${err.message}`);
  }
}

export class ConflictoPod extends Error {
  constructor() {
    super('La biblioteca cambió en el pod desde la última lectura.');
    this.name = 'ConflictoPod';
  }
}

// Devuelve { datos, etag }, o { datos: null } si todavía no existe.
export async function leerJson(url) {
  const { fetch } = await contextoMusica();
  const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  if (res.status === 404) return { datos: null, etag: null };
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  return { datos: await res.json(), etag: res.headers.get('ETag') };
}

// Escritura condicional: con el ETag de la última lectura (If-Match), o
// exigiendo que no exista (If-None-Match) si es la primera vez. Así otro
// dispositivo no se pisa en silencio. Devuelve el ETag nuevo.
export async function guardarJson(url, datos, { etag, existe }) {
  const { fetch } = await contextoMusica();
  const condicion = etag ? { 'If-Match': etag } : existe ? {} : { 'If-None-Match': '*' };
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...condicion },
    body: JSON.stringify(datos, null, 2),
  });
  if (res.status === 412) throw new ConflictoPod();
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  const nuevo = res.headers.get('ETag');
  if (nuevo) return nuevo;
  const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
  return head.headers.get('ETag');
}
