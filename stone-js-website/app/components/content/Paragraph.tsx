import { JSX, ReactNode } from 'react'

/** A paragraph of an article. */
export function Paragraph ({ children }: { children: ReactNode }): JSX.Element {
  return <p>{children}</p>
}

/** A bulleted or numbered list of an article. */
export function ItemList ({ ordered = false, items }: { ordered?: boolean, items: ReactNode[] }): JSX.Element {
  const Tag = ordered ? 'ol' : 'ul'
  return <Tag>{items.map((item, i) => <li key={i}>{item}</li>)}</Tag>
}

/** A call to action set as a button, on its own line. */
export function ActionLink ({ href, children }: { href: string, children: ReactNode }): JSX.Element {
  return <p><a className='btn btn-primary' href={href} style={{ marginTop: 4 }}>{children}</a></p>
}
