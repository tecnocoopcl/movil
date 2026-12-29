import {
  createAclFromFallbackAcl,
  getAgentResourceAccessAll,
  getResourceAcl,
  getResourceInfoWithAcl,
  hasAccessibleAcl,
  hasFallbackAcl,
  hasResourceAcl,
  saveAclFor,
  setAgentDefaultAccess,
  setAgentResourceAccess,
} from '@inrupt/solid-client'

/**
 * El permiso para que la API lea el calendario del socio (WAC, ADR-009 de
 * espacio): solo lectura, solo en la carpeta de los calendarios.
 *
 * Un calendario compartido tiene su propio `.acl`, que tapa el de la carpeta
 * de arriba: a esos hay que darles el permiso uno por uno.
 */

const LECTURA = { read: true, append: false, write: false, control: false }
const NADA = { read: false, append: false, write: false, control: false }

async function cambiar(url, servicio, webId, fetch, acceso, { crear }) {
  const recurso = await getResourceInfoWithAcl(url, { fetch })
  if (!hasAccessibleAcl(recurso)) throw new Error('No se pudieron leer los permisos de tu calendario.')
  let acl
  if (hasResourceAcl(recurso)) acl = getResourceAcl(recurso)
  else if (!crear) return
  else if (hasFallbackAcl(recurso)) acl = createAclFromFallbackAcl(recurso)
  else throw new Error('No se pudieron leer los permisos de tu calendario.')

  const tiene = getAgentResourceAccessAll(acl)
  // Un ACL sin nadie que lo gestione no tiene vuelta atrás desde la app.
  if (!tiene[webId]?.control) throw new Error('Tu cuenta no gestiona los permisos de este calendario.')
  if (acceso === NADA && !tiene[servicio]) return
  acl = setAgentResourceAccess(acl, servicio, acceso)
  acl = setAgentDefaultAccess(acl, servicio, acceso)
  try {
    await saveAclFor(recurso, acl, { fetch })
  } catch (err) {
    // El mensaje de la librería trae el .acl entero: no es para mostrar.
    console.warn(err)
    throw new Error('Tu pod no aceptó el cambio de permisos. Intenta de nuevo.', { cause: err })
  }
}

/** `carpeta` es `Aplicaciones/calendario/data/`, y `calendarios`, las URL de cada uno. */
export async function darLectura({ carpeta, calendarios, servicio, webId, fetch }) {
  await cambiar(carpeta, servicio, webId, fetch, LECTURA, { crear: true })
  for (const url of calendarios) await cambiar(url, servicio, webId, fetch, LECTURA, { crear: false })
}

export async function quitarLectura({ carpeta, calendarios, servicio, webId, fetch }) {
  for (const url of [...calendarios, carpeta]) await cambiar(url, servicio, webId, fetch, NADA, { crear: false })
}
