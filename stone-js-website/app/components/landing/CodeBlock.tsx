import { CSSProperties, JSX } from 'react'

/** The three colours of the highlighter: keyword (`lp-kw`), string (`lp-st`), comment (`lp-cm`). */
export type CodeKind = 'kw' | 'st' | 'cm'

export interface CodeToken {
  /** `undefined` for plain text. */
  kind?: CodeKind
  text: string
}

/**
 * The highlighter, applied one line at a time: a line comment, a quoted string, a decorator, or a keyword.
 * A deliberately small grammar: three colours are enough to make a listing readable.
 */
const PATTERN = /(\/\/.*$)|('(?:[^'\\]|\\.)*')|(@[A-Za-z]+)|\b(import|export|class|from|const|return|constructor|this|async|await)\b/g

const lineTokens = (line: string): CodeToken[] => {
  const tokens: CodeToken[] = []
  let from = 0
  for (const match of line.matchAll(PATTERN)) {
    const start = match.index ?? 0
    if (start > from) tokens.push({ text: line.slice(from, start) })
    const kind: CodeKind = match[1] !== undefined ? 'cm' : match[2] !== undefined ? 'st' : 'kw'
    tokens.push({ kind, text: match[0] })
    from = start + match[0].length
  }
  if (from < line.length) tokens.push({ text: line.slice(from) })
  return tokens
}

/** Splits a source listing into typed tokens. Line breaks are kept as plain text, so a `<pre>` renders it as written. */
export function tokenize (source: string): CodeToken[] {
  return source.split('\n').flatMap((line, index) => [
    ...(index > 0 ? [{ text: '\n' }] : []),
    ...lineTokens(line)
  ])
}

/** Highlighted code as React elements, for the inside of a `<pre>` or any element that keeps white space. Nothing is injected as HTML. */
export function CodeTokens ({ source }: { source: string }): JSX.Element {
  return (
    <>
      {tokenize(source).map((token, index) => token.kind === undefined
        ? token.text
        : <span key={index} className={`lp-${token.kind}`}>{token.text}</span>)}
    </>
  )
}

export interface CodeBlockProps {
  /** The listing, as written. */
  source: string
  className?: string
  style?: CSSProperties
  /** Colour keywords, strings and comments. Off for a terminal session, where `@scope/package` is not a decorator. */
  highlight?: boolean
}

/** A listing in a `<pre>`, highlighted unless told not to. The listing is content (a `.txt` file imported with `?raw`), never a literal of the component. */
export function CodeBlock ({ source, className, style, highlight = true }: CodeBlockProps): JSX.Element {
  return (
    <pre className={className} style={style}>
      {highlight ? <CodeTokens source={source} /> : source}
    </pre>
  )
}
