/**
 * Deja un archivo en el teléfono. Donde se puede, con la hoja de compartir del
 * sistema: en una app instalada en iOS es la forma de llevarlo a Archivos, a
 * Fotos o a otra app. Si no, como una descarga común.
 *
 * El sistema solo la abre justo después de un toque: si la descarga tardó,
 * devuelve `false` y hay que ofrecer un botón que llame de nuevo.
 */
export async function guardar(archivo) {
  const tactil = window.matchMedia('(pointer: coarse)').matches
  if (tactil && navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo] })
      return true
    } catch (err) {
      if (err?.name === 'AbortError') return true // La cerró sin elegir.
      if (err?.name === 'NotAllowedError') return false
    }
  }
  const href = URL.createObjectURL(archivo)
  const a = Object.assign(document.createElement('a'), { href, download: archivo.name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
  return true
}
