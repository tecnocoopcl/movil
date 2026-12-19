/**
 * Un JSON del pod: la configuración o la caché de una app, en
 * `Aplicaciones/<app>/`. `fetch` llega inyectado y ya autorizado por el
 * broker; aquí no se decide qué URL puede tocarse.
 */

/** Lee un JSON del pod. `null` si no existe todavía o está corrupto. */
export async function leerJson(url, { fetch }) {
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`No se pudo leer ${url} (${res.status})`)
  try {
    return await res.json()
  } catch {
    // Uno corrupto no debe dejar la app inservible: se parte de cero.
    return null
  }
}

/** Guarda un JSON en el pod. CSS crea las carpetas intermedias con el PUT. */
export async function guardarJson(url, datos, { fetch }) {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(datos, null, 2),
  })
  if (!res.ok) throw new Error(`No se pudo guardar ${url} (${res.status})`)
}
