import { JSX, ReactNode } from 'react'

export interface TickItem {
  /** The bold opening of the item. */
  title: ReactNode
  /** What follows it, in grey. */
  text: ReactNode
}

export interface TickListProps {
  items: readonly TickItem[]
  /** Space between two items, as a CSS length. */
  gap: string
}

/** A list of arguments: a tick, a bold opening and a grey sentence. */
export function TickList ({ items, gap }: TickListProps): JSX.Element {
  return (
    <ul style={{ listStyle: 'none', margin: '28px 0 0', padding: '0', display: 'flex', flexDirection: 'column', gap }}>
      {items.map((item, index) => (
        <li key={index} style={{ display: 'flex', gap: '14px', fontSize: '16px' }}>
          <span className='tick' />
          <span>
            <b style={{ fontWeight: '600' }}>{item.title}</b>
            {' '}
            <span style={{ color: 'var(--gres)' }}>{item.text}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
