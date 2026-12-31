import { JSX, ReactNode, ElementType } from 'react'

/**
 * Inline markup a catalog string may carry. A deliberately small, closed set: a translator can emphasise
 * and link, never inject arbitrary HTML (there is no `dangerouslySetInnerHTML` anywhere).
 *
 *   <code>x</code>  <strong>x</strong>  <em>x</em>  <kbd>x</kbd>  <br/>
 *   <a href="https://...">x</a>      an external link (opens in a new tab)
 *   <link to="/docs/x">x</link>      an internal link (rendered by the `link` component, so the router handles it)
 */
export interface RichTextProps {
  /** The catalog string, with the inline markup above. */
  text: string
  /** How an internal `<link to>` is drawn. Defaults to a plain anchor, a view passes the router's link. */
  link?: ElementType<{ to: string, children?: ReactNode }>
}

type Node = string | { tag: string, attrs: Record<string, string>, children: Node[] }

const TAG = /<(\/?)(code|strong|em|kbd|a|link|br)((?:\s+[a-z-]+="[^"]*")*)\s*(\/?)>/g
const ATTR = /([a-z-]+)="([^"]*)"/g

/** A literal `<`, `>` or `&` in a catalog string is written `&lt;`, `&gt;`, `&amp;`, so it can never be taken for markup. */
const unescape = (text: string): string => text.replace(/&(lt|gt|amp);/g, (_, name: string) => (name === 'lt' ? '<' : name === 'gt' ? '>' : '&'))

/** Parse a catalog string into a small tree. Unknown or unbalanced markup is kept as literal text. */
export function parseRichText (text: string): Node[] {
  const root: Node[] = []
  const stack: Array<{ tag: string, attrs: Record<string, string>, children: Node[] }> = []
  const push = (node: Node): void => { (stack.length > 0 ? stack[stack.length - 1].children : root).push(node) }
  let last = 0
  for (const match of text.matchAll(TAG)) {
    const [raw, closing, tag, attrSource, selfClosing] = match
    if ((match.index ?? 0) > last) push(text.slice(last, match.index))
    last = (match.index ?? 0) + raw.length
    if (tag === 'br' || selfClosing === '/') { push({ tag, attrs: {}, children: [] }); continue }
    if (closing === '/') {
      if (stack.length > 0 && stack[stack.length - 1].tag === tag) { const done = stack.pop(); if (done !== undefined) push(done) } else push(raw)
      continue
    }
    const attrs: Record<string, string> = {}
    for (const a of attrSource.matchAll(ATTR)) attrs[a[1]] = a[2]
    stack.push({ tag, attrs, children: [] })
  }
  if (last < text.length) push(text.slice(last))
  while (stack.length > 0) { const open = stack.pop(); if (open !== undefined) push(`<${open.tag}>`) }
  return root
}

function render (nodes: Node[], link: RichTextProps['link'], prefix = ''): ReactNode[] {
  return nodes.map((node, i) => {
    const key = `${prefix}${i}`
    if (typeof node === 'string') return unescape(node)
    const kids = render(node.children, link, `${key}.`)
    switch (node.tag) {
      case 'br': return <br key={key} />
      case 'code': return <code key={key}>{kids}</code>
      case 'strong': return <strong key={key}>{kids}</strong>
      case 'em': return <em key={key}>{kids}</em>
      case 'kbd': return <kbd key={key}>{kids}</kbd>
      case 'a': return <a key={key} href={node.attrs.href} target='_blank' rel='noopener noreferrer'>{kids}</a>
      case 'link': {
        const Link = link
        const to = node.attrs.to ?? '#'
        return Link !== undefined ? <Link key={key} to={to}>{kids}</Link> : <a key={key} href={to}>{kids}</a>
      }
      default: return kids
    }
  })
}

/** Renders a catalog string with its inline markup. Pure: the string is the only input. */
export function RichText ({ text, link }: RichTextProps): JSX.Element {
  return <>{render(parseRichText(text), link)}</>
}
