import { JSX, ReactNode } from 'react'

export interface ErrorPanelProps {
  /** The status code, drawn large (decorative: the title says it in words). */
  code: ReactNode
  /** The small line above the title. */
  eyebrow: ReactNode
  title: ReactNode
  /** The sentence under the title. */
  lede: ReactNode
  /** The ways out: links or buttons. */
  actions: ReactNode
}

/** What a page that cannot be shown says: the code, what happened, and where to go next. */
export function ErrorPanel ({ code, eyebrow, title, lede, actions }: ErrorPanelProps): JSX.Element {
  return (
    <section className='wrap error-panel'>
      <p className='error-code' aria-hidden='true'>{code}</p>
      <p className='eyebrow'><span className='psi'>ψ</span>{eyebrow}</p>
      <h1 className='mono-title'>{title}</h1>
      <p className='lede'>{lede}</p>
      <div className='error-actions'>{actions}</div>
    </section>
  )
}
