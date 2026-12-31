/** How a managed block is fenced: HTML comments in Markdown, `#` comments in TOML. */
export type MarkerStyle = 'html' | 'hash'

/** The outcome of putting a block in a file's text. */
export type BlockUpsert = { text: string } | { damaged: string }

const BEGIN: Record<MarkerStyle, RegExp> = {
  html: /^<!-- stone-js:begin\b.*-->[ \t]*$/,
  hash: /^# stone-js:begin\b.*$/
}

const END: Record<MarkerStyle, RegExp> = {
  html: /^<!-- stone-js:end -->[ \t]*$/,
  hash: /^# stone-js:end[ \t]*$/
}

/** The line that opens the block, which carries the version that wrote it. */
export function beginMarker (style: MarkerStyle, version: string): string {
  const note = `stone-js:begin (managed by stone mcp --init, version ${version})`
  return style === 'html' ? `<!-- ${note} -->` : `# ${note}`
}

/** The line that closes the block. */
export function endMarker (style: MarkerStyle): string {
  return style === 'html' ? '<!-- stone-js:end -->' : '# stone-js:end'
}

/** Where a marker line sits in the text: from its first character to the end of its line, without the break. */
interface Marker {
  start: number
  end: number
  /** The line break that ends the line (`\r\n` or `\n`), empty on the last line. */
  eol: string
}

/** Find the marker lines of one kind. */
function scan (text: string, pattern: RegExp): Marker[] {
  const found: Marker[] = []
  let offset = 0
  for (const raw of text.split('\n')) {
    const crlf = raw.endsWith('\r')
    const line = crlf ? raw.slice(0, -1) : raw
    if (pattern.test(line)) { found.push({ start: offset, end: offset + line.length, eol: crlf ? '\r\n' : '\n' }) }
    offset += raw.length + 1
  }
  return found
}

/**
 * Put a managed block in a text: replace the block between the markers when they are there, append
 * it when they are not, and refuse to guess when the markers are damaged.
 *
 * Only the lines from the begin marker to the end marker are ever replaced, so the developer's text
 * above and below is kept byte for byte, with the line endings the file already uses.
 *
 * @param existing - The current text, or `undefined` when the file does not exist.
 * @param lines - The lines of the block, without the markers.
 * @param style - How the markers are written.
 * @param version - The version stamped on the begin marker.
 * @param header - What a new file starts with, before the block (for example front matter).
 * @returns The new text, or why the markers are damaged.
 */
export function upsertBlock (existing: string | undefined, lines: string[], style: MarkerStyle, version: string, header: string = ''): BlockUpsert {
  const wrap = (eol: string): string => [beginMarker(style, version), ...lines, endMarker(style)].join(eol)

  if (existing === undefined || existing.length === 0) { return { text: `${header}${wrap('\n')}\n` } }

  const begins = scan(existing, BEGIN[style])
  const ends = scan(existing, END[style])

  if (begins.length === 0 && ends.length === 0) {
    const eol = existing.includes('\r\n') ? '\r\n' : '\n'
    let text = existing.endsWith('\n') ? existing : `${existing}${eol}`
    if (!/(\r?\n){2}$/.test(text)) { text += eol }
    return { text: `${text}${wrap(eol)}${eol}` }
  }

  if (begins.length === 1 && ends.length === 1 && begins[0].start < ends[0].start) {
    return { text: `${existing.slice(0, begins[0].start)}${wrap(begins[0].eol)}${existing.slice(ends[0].end)}` }
  }

  return { damaged: `found ${String(begins.length)} begin marker line(s) and ${String(ends.length)} end marker line(s), and expected exactly one of each with the begin first` }
}
