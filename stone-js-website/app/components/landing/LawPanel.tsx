import { JSX, ReactNode } from 'react'

export interface LawPanelProps {
  /** A figure that illustrates the law. */
  figure: ReactNode
  /** The law's name, as a caption. */
  law: ReactNode
  title: ReactNode
  text: ReactNode
  /** The proof, in code: a snippet, a caption, anything that shows the law ships. */
  children: ReactNode
}

/** The frame of a law's panel: the figure and the words on the left, the code on the right. */
export function LawPanel ({ figure, law, title, text, children }: LawPanelProps): JSX.Element {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '28px 40px', alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 260px', minWidth: '0' }}>
        {figure}
        <p className='law' style={{ marginTop: '20px' }}>{law}</p>
        <h3>{title}</h3>
        <p className='pl'>{text}</p>
      </div>
      <div style={{ flex: '1 1 280px', minWidth: '0' }}>{children}</div>
    </div>
  )
}

/** The caption under a snippet. */
export function LawNote ({ children }: { children: ReactNode }): JSX.Element {
  return <p className='m' style={{ margin: '14px 0 0', fontSize: '12.5px', color: 'var(--gres)' }}>{children}</p>
}
