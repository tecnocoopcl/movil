import { useEffect, useRef } from 'react'

/** Desde aquí, soltar cuenta. */
const UMBRAL = 56
const TOPE = 76
/** Lo que se mueve el dedo antes de decidir que es un gesto y no un toque. */
const INICIO = 10
/** El borde izquierdo es de iOS: deslizar desde ahí vuelve atrás. */
const BORDE = 24
const MANTENER_MS = 420

/**
 * Deslizar `ref` a la derecha con el dedo llama a `alSoltar`. Mueve el elemento
 * con `--corrido` y `--avance` (0 a 1), sin volver a dibujar React. El
 * elemento lleva `touch-action: pan-y`: si el dedo va en vertical, el navegador
 * desplaza la lista y cancela el gesto. Dejar el dedo quieto llama a `alMantener`.
 */
export function useDeslizar(ref, alSoltar, alMantener) {
  const gesto = useRef(null) // { id, x, y, activo, listo, reloj }

  const soltar = () => {
    clearTimeout(gesto.current?.reloj)
    gesto.current = null
    const el = ref.current
    el?.classList.remove('is-deslizando', 'is-listo')
    el?.style.removeProperty('--corrido')
    el?.style.removeProperty('--avance')
  }

  // Si deja de poder responderse a mitad del gesto, vuelve a su lugar.
  const activo = Boolean(alSoltar)
  useEffect(() => {
    if (!activo) soltar()
  })
  useEffect(() => () => clearTimeout(gesto.current?.reloj), [])
  if (!activo) return {}

  return {
    onPointerDown(e) {
      if (!e.isPrimary || e.pointerType === 'mouse') return soltar()
      clearTimeout(gesto.current?.reloj)
      const reloj = setTimeout(() => {
        soltar()
        navigator.vibrate?.(10)
        alMantener()
      }, MANTENER_MS)
      gesto.current = { id: e.pointerId, x: e.clientX, y: e.clientY, activo: false, listo: false, reloj }
    },
    onPointerMove(e) {
      const g = gesto.current
      if (!g || e.pointerId !== g.id) return
      const dx = e.clientX - g.x
      if (!g.activo) {
        // Hacia el otro lado, en vertical o seleccionando texto: no es para nosotros.
        if (dx < -INICIO || Math.abs(e.clientY - g.y) > Math.max(INICIO, dx) || !getSelection().isCollapsed) return soltar()
        if (dx < INICIO) return
        if (g.x < BORDE) return soltar()
        clearTimeout(g.reloj)
        g.activo = true
        ref.current.setPointerCapture(g.id)
        ref.current.classList.add('is-deslizando')
      }
      const corrido = Math.min(Math.max(dx - INICIO, 0), TOPE)
      const listo = corrido >= UMBRAL
      if (listo && !g.listo) navigator.vibrate?.(10)
      g.listo = listo
      ref.current.classList.toggle('is-listo', listo)
      ref.current.style.setProperty('--corrido', `${corrido}px`)
      ref.current.style.setProperty('--avance', Math.min(corrido / UMBRAL, 1))
    },
    onPointerUp(e) {
      const g = gesto.current
      if (!g || e.pointerId !== g.id) return
      soltar()
      if (g.listo) alSoltar()
    },
    onPointerCancel: soltar,
    // En Android, mantener presionado abre además el menú del navegador.
    onContextMenu(e) {
      if (e.nativeEvent.pointerType !== 'mouse') e.preventDefault()
    },
  }
}
