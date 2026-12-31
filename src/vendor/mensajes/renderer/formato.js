export const hora = (iso) => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })

export function etiquetaDia(clave) {
  const hoy = new Date()
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1)
  const k = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (clave === k(hoy)) return 'Hoy'
  if (clave === k(ayer)) return 'Ayer'
  const [y, m, d] = clave.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })
}

export function corta(ms) {
  const d = new Date(ms)
  return d.toDateString() === new Date().toDateString() ? hora(ms) : d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })
}

/** Electron antepone el canal y la clase al mensaje de un error de main. */
export const mensajeDe = (err) => err.message.replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')
