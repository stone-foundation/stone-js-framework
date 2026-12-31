import type { Plugin } from 'vite'

/**
 * What the development server counts as the address of a script.
 */
export const SCRIPT_ADDRESS: RegExp = /\.(ts|tsx|js|mjs|jsx|mjsx)$/i

/**
 * A Vite plugin that answers 404 to the address of a script that is not one.
 *
 * Vite answers any address it cannot serve with the application shell: that is what makes a deep link
 * of a single-page application work, and it is what a stylesheet or a JSON file nobody wrote gets. For
 * the address of a script it is the wrong answer: the browser is told `200` for a script that does
 * not exist, and it refuses what it is given (`text/html`) with a message about a MIME type, which
 * sends the reader looking at the wrong thing. The script is not there, and 404 says so.
 *
 * It runs after Vite's own middleware, so it only ever sees an address Vite could not serve: a script
 * of the application, of `public/`, of a dependency or a virtual one is answered before it gets here.
 * By then Vite has rewritten the address to the application shell, so the address that was asked for is
 * read from `originalUrl`.
 *
 * @returns The Vite plugin.
 */
export function unknownScriptVitePlugin (): Plugin {
  return {
    name: 'stone:unknown-script',
    configureServer (server) {
      return () => {
        server.middlewares.use((req, res, next) => {
          const pathname = (req.originalUrl ?? req.url ?? '').split('?')[0]

          if (!SCRIPT_ADDRESS.test(pathname)) {
            next()
            return
          }

          res.statusCode = 404
          res.end()
        })
      }
    }
  }
}
