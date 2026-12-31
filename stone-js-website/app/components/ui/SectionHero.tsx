import { JSX, ReactNode } from 'react'

export interface SectionHeroProps {
  /** The small line above the title. */
  eyebrow: ReactNode
  title: ReactNode
  /** The sentence under the title. */
  lede: ReactNode
}

/** The opening block of a content page: an eyebrow, a large title and a lede. */
export function SectionHero ({ eyebrow, title, lede }: SectionHeroProps): JSX.Element {
  return (
    <header className='section-hero'>
      <p className='eyebrow'><span className='psi'>ψ</span>{eyebrow}</p>
      <h1 className='mono-title'>{title}</h1>
      <p className='lede'>{lede}</p>
    </header>
  )
}
