/**
 * Code listings are kept apart from the words: `content/<kind>/snippets/<id>.txt`, one file per page, the listings of
 * the page one after the other, each opened by a line `=== <name> ===`. Code is not translated, so it is written once for
 * every language, and it stays out of the JSON where it would need escaping.
 */
const MARK = /^=== ([\w.-]+) ===\n/m

/**
 * Read a snippet file.
 *
 * @param source - The text of the file.
 * @returns The listings by name.
 */
export function parseSnippets (source: string): Record<string, string> {
  const listings: Record<string, string> = {}
  const parts = source.split(new RegExp(MARK.source, 'gm'))
  // split with a capture group alternates: [before, name, body, name, body, ...]
  for (let i = 1; i < parts.length; i += 2) listings[parts[i]] = parts[i + 1].replace(/\n$/, '')
  return listings
}
