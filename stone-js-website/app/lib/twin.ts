/**
 * The address of the Markdown twin of a page: the page's own address followed by `.md` (`/docs/start/install` has its twin at
 * `/docs/start/install.md`). `scripts/build-markdown.mjs` writes the twins at build, from the same content the page is drawn from.
 */
export const twinOf = (path: string): string => `${path}.md`
