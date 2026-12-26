import { JSX } from 'react'

export interface Pair {
  left: string
  right: string
}

/** Two spellings of the same thing, one per row, with a double arrow between them. */
export function PairList ({ pairs }: { pairs: readonly Pair[] }): JSX.Element {
  return (
    <div style={{ marginTop: '28px' }}>
      {pairs.map((pair, index) => (
        <div key={pair.left} className='pair' style={index === pairs.length - 1 ? { borderBottom: '1px solid var(--trait)' } : undefined}>
          <span>{pair.left}</span>
          <b>↔</b>
          <span>{pair.right}</span>
        </div>
      ))}
    </div>
  )
}
