/** Lo que `almacen` y `mensajes` usan de Node, para el navegador. Propio de móvil. */

export const randomUUID = () => crypto.randomUUID()

/** Para datos JSON: sin importar el orden de las claves. */
export function isDeepStrictEqual(a, b) {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const claves = Object.keys(a)
  return claves.length === Object.keys(b).length && claves.every((k) => Object.hasOwn(b, k) && isDeepStrictEqual(a[k], b[k]))
}
