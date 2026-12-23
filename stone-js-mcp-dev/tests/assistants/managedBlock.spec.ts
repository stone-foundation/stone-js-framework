import { beginMarker, endMarker, upsertBlock } from '../../src/assistants/managedBlock'

const BLOCK = ['line one', 'line two']

describe('upsertBlock', () => {
  it('creates a text made of the block, with the header a new file needs', () => {
    expect(upsertBlock(undefined, BLOCK, 'html', '1.0.0')).toEqual({ text: `${beginMarker('html', '1.0.0')}\nline one\nline two\n<!-- stone-js:end -->\n` })
    expect(upsertBlock('', BLOCK, 'hash', '1.0.0', 'header\n\n')).toEqual({ text: `header\n\n# stone-js:begin (managed by stone mcp --init, version 1.0.0)\nline one\nline two\n${endMarker('hash')}\n` })
  })

  it('leaves a text that is already up to date byte for byte', () => {
    const first = (upsertBlock('# Mine\n', BLOCK, 'html', '1.0.0') as { text: string }).text

    expect(upsertBlock(first, BLOCK, 'html', '1.0.0')).toEqual({ text: first })
  })

  it('does not stack a second blank line on a file that already ends with one', () => {
    const result = upsertBlock('# Mine\n\n', BLOCK, 'html', '1.0.0') as { text: string }

    expect(result.text.startsWith('# Mine\n\n<!--')).toBe(true)
  })

  it('treats marker-like text that is not on a line of its own as ordinary text', () => {
    const text = 'Write <!-- stone-js:begin --> and <!-- stone-js:end --> in prose.\n'

    const result = upsertBlock(text, BLOCK, 'html', '1.0.0') as { text: string }

    expect(result.text.startsWith(text)).toBe(true)
    expect(result.text.match(/stone-js:begin/g)).toHaveLength(2)
  })

  it('rewrites a block whose end is the last line of a file with no final newline', () => {
    const old = `${beginMarker('html', '0.1.0')}\nold\n<!-- stone-js:end -->`

    expect(upsertBlock(old, BLOCK, 'html', '1.0.0')).toEqual({ text: `${beginMarker('html', '1.0.0')}\nline one\nline two\n<!-- stone-js:end -->` })
  })

  it('names the damage when the markers are not one begin followed by one end', () => {
    expect(upsertBlock(`${beginMarker('html', '1')}\n`, BLOCK, 'html', '1.0.0')).toEqual({ damaged: expect.stringContaining('found 1 begin marker line(s) and 0 end marker line(s)') })
    expect(upsertBlock('<!-- stone-js:end -->\n', BLOCK, 'html', '1.0.0')).toEqual({ damaged: expect.stringContaining('found 0 begin marker line(s) and 1 end marker line(s)') })
  })
})
