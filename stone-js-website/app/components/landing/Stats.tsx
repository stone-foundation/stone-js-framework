import { JSX, ReactNode } from 'react'

export interface StatItem {
  id: string
  value: ReactNode
  label: ReactNode
}

/** A row of large figures, each with what it counts. */
export function StatStrip ({ stats }: { stats: readonly StatItem[] }): JSX.Element {
  return (
    <div style={{ marginTop: '48px', display: 'flex', flexWrap: 'wrap', borderTop: '1px solid var(--trait)' }}>
      {stats.map((stat) => (
        <div key={stat.id} className='lp-stat' style={{ flex: '1 1 220px', padding: '32px 24px' }}>
          <div className='d statn' style={{ fontSize: '60px', fontWeight: '600', lineHeight: '1', color: 'var(--braise)' }}>
            {stat.value}
          </div>
          <div className='m' style={{ marginTop: '12px', fontSize: '12px', letterSpacing: '.16em', textTransform: 'uppercase', color: 'var(--gres)' }}>
            {stat.label}
          </div>
        </div>
      ))}
    </div>
  )
}

export interface PillarItem {
  id: string
  kicker: ReactNode
  title: ReactNode
  text: ReactNode
}

/** A row of short promises: a label, a title and a sentence each, under a rule. */
export function PillarRow ({ items }: { items: readonly PillarItem[] }): JSX.Element {
  return (
    <div style={{ marginTop: '40px', display: 'flex', flexWrap: 'wrap', gap: '0' }}>
      {items.map((item, index) => (
        <div key={item.id} className='pc' style={{ flex: '1 1 280px', padding: index === items.length - 1 ? '28px 0 8px 0' : '28px 36px 8px 0', borderTop: '1px solid var(--trait)' }}>
          <p className='law'>{item.kicker}</p>
          <h3 className='d' style={{ margin: '10px 0 0', fontSize: '21px', fontWeight: '600' }}>{item.title}</h3>
          <p style={{ margin: '12px 0 0', fontSize: '15px', color: 'var(--gres)' }}>{item.text}</p>
        </div>
      ))}
    </div>
  )
}
