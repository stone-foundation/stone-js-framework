/**
 * Two Vite features the site relies on, typed here because the site does not depend on `vite` directly (the build owns it).
 */

/** A file imported as its text: `import source from './x.txt?raw'`. Used for code listings, which are content, not code. */
declare module '*?raw' {
  const content: string
  export default content
}

interface ImportMeta {
  /** Lazy imports of every file matching a glob, keyed by the path as written in the pattern. */
  glob: <T = unknown>(pattern: string | string[], options?: { query?: string, import?: string }) => Record<string, () => Promise<T>>
}
