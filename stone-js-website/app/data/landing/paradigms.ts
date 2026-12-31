import declarative from '../snippets/landing/paradigms.declarative.txt?raw'
import imperative from '../snippets/landing/paradigms.imperative.txt?raw'

/**
 * The two ways to write the same state, as short pairs. They are code, so they are the same in every language,
 * and they sit in a `.ts` file on purpose: a line of a `.tsx` starting with a decorator name trips the build.
 */
export interface ParadigmPair {
  declarative: string
  imperative: string
}

export const PARADIGM_PAIRS: readonly ParadigmPair[] = [
  { declarative: '@StoneApp()', imperative: 'defineStoneApp()' },
  { declarative: '@EventHandler · @Get', imperative: 'defineRoutes()' },
  { declarative: '@Configuration', imperative: 'defineConfig()' }
]

/** The listing of each style, as written in its `.txt` file (a listing is content, not code: see `data/snippets`). */
export const PARADIGM_SOURCES = { declarative, imperative }
