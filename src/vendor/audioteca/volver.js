/**
 * Adónde lleva «← Volver»: siempre un nivel arriba, venga de donde venga. De
 * una pieza a su serie; de una serie o un autor, al inicio. { href, texto }, o
 * null si la vista no lo lleva.
 */
export function volverA(ruta) {
  switch (ruta.vista) {
    case 'pieza':
      return { href: `/${ruta.cuenta}/${ruta.serie}`, texto: 'Volver a la serie' }
    case 'serie':
    case 'autor':
      return { href: '/', texto: 'Volver al inicio' }
    default:
      return null
  }
}
