import { JSX } from 'react'

export interface MarqueeBandProps {
  /** The line above the band. */
  heading: string
  /** The names that scroll past, in order. */
  items: readonly string[]
}

const MASK = 'linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)'

function Row ({ items, hidden }: { items: readonly string[], hidden?: boolean }): JSX.Element {
  return (
    <div style={{ display: 'flex', gap: '0' }} aria-hidden={hidden === true ? 'true' : undefined}>
      {items.map((item) => (
        <span key={item} className='d' style={{ fontSize: '22px', fontWeight: '500', color: 'var(--gres)', whiteSpace: 'nowrap' }}>
          {item}
          <i style={{ display: 'inline-block', width: '6px', height: '6px', margin: '0 30px', borderRadius: '50%', background: 'var(--cuivre)', verticalAlign: 'middle', opacity: '.7' }} />
        </span>
      ))}
    </div>
  )
}

/**
 * A band of names scrolling endlessly under a line. The row is drawn twice, the second one hidden from assistive technology,
 * so the loop has no seam: the animation moves the pair by exactly one row.
 */
export function MarqueeBand ({ heading, items }: MarqueeBandProps): JSX.Element {
  return (
    <section className='sec dk' style={{ borderTop: '1px solid var(--trait)', padding: '30px 0' }}>
      <p className='m' style={{ margin: '0 0 18px', textAlign: 'center', fontSize: '11px', letterSpacing: '.22em', textTransform: 'uppercase', color: 'var(--gres)' }}>{heading}</p>
      <div style={{ overflow: 'hidden', WebkitMaskImage: MASK, maskImage: MASK }}>
        <div className='mq' style={{ gap: '0' }}>
          <Row items={items} />
          <Row items={items} hidden />
        </div>
      </div>
    </section>
  )
}
