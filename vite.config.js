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
        prefixSelector({
          prefix: '.musica-app',
          includeFiles: [/src\/vendor\/musica\/musica\.css$/],
          transform(prefix, selector, prefixedSelector) {
            // Los tokens, y lo que se monta en <body> (menús y ventanas).
            if (selector === ':root' || /^\.(menu|about-modal|video-modal)/.test(selector)) return selector
            if (selector === 'body' || selector.startsWith(prefix)) return selector.replace('body', prefix)
            if (selector.startsWith('.con-player')) return prefix + selector
            if (selector.startsWith(':root')) return selector.replace(' ', ` ${prefix} `)
            return prefixedSelector
          },
        }),
        prefixSelector({
          prefix: '.archivos-movil',
          includeFiles: [/src\/vendor\/archivos\/archivos\.css$/],
        }),
      ],
    },
  },
})
