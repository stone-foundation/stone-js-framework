import { JSX, ReactNode } from 'react'

export interface WallSponsors {
  title: ReactNode
  caption: ReactNode
  /** What an empty place reads. */
  slot: ReactNode
  /** How many empty places there are. */
  slots: number
}

export interface WallBackers {
  title: ReactNode
  caption: ReactNode
  /** How many faces are drawn. */
  avatars: number
}

export interface SponsorWallProps {
  sponsors: WallSponsors
  backers: WallBackers
  /** Under the wall: a line about it and what to do next. */
  footer: ReactNode
}

const places = (count: number): number[] => Array.from({ length: count }, (_, index) => index)

/** The wall of sponsors and backers: empty places to fill, and a footer inviting to fill them. */
export function SponsorWall ({ sponsors, backers, footer }: SponsorWallProps): JSX.Element {
  return (
    <div className='wall' style={{ marginTop: '24px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '36px 56px' }}>
        <div style={{ flex: '1.4 1 420px', minWidth: '0' }}>
          <div className='tier-h'>
            <p className='law'>{sponsors.title}</p>
            <p className='tier-n'>{sponsors.caption}</p>
          </div>
          <div className='tier-b' style={{ gap: '14px' }}>
            {places(sponsors.slots).map((place) => <span key={place} className='slot'><span>{sponsors.slot}</span></span>)}
          </div>
        </div>
        <div style={{ flex: '1 1 360px', minWidth: '0' }}>
          <div className='tier-h'>
            <p className='law'>{backers.title}</p>
            <p className='tier-n'>{backers.caption}</p>
          </div>
          <div className='tier-b' style={{ gap: '10px' }}>
            {places(backers.avatars).map((place) => <span key={place} className='av' />)}
          </div>
        </div>
      </div>
      <div style={{ marginTop: '36px', paddingTop: '28px', borderTop: '1px solid var(--trait)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '18px 32px' }}>
        {footer}
      </div>
    </div>
  )
}
