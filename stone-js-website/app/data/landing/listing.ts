/**
 * A code listing, as imported with `?raw` from `app/data/snippets/landing`. An editor may end a text file with a newline,
 * which a `<pre>` would show as an empty last line: the listing is what is written, without it.
 */
export const listing = (raw: string): string => raw.replace(/\n$/, '')
