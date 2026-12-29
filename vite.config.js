import prefixSelector from 'postcss-prefix-selector'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * espacio en el celular: un sitio estático (PWA) que se publica en Pages.
 * En desarrollo se abre en localhost:5180; el login vuelve a esa misma URL.
 * En producción: movil.tecnocooperativa.cl (GitHub Pages).
 */
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: { outDir: 'dist', emptyOutDir: true },
  server: { port: 5180, strictPort: true, host: true },
  css: {
    postcss: {
      plugins: [
        prefixSelector({
          prefix: '.audioteca',
          includeFiles: [/src\/vendor\/audioteca\/index\.css$/],
          transform(prefix, selector, prefixedSelector) {
            if ([':root', 'html', 'body'].includes(selector)) return prefix
            if (selector === 'main') return `${prefix} .audioteca__contenido`
            return prefixedSelector
          },
        }),
      ],
    },
  },
})
