import { JSX, ReactNode } from 'react'

export interface ShowcaseProps {
  /** The story: a label, a title, a sentence, an action. */
  main: ReactNode
  /** The facts beside it. */
  aside: ReactNode
}

/** A large card on obsidian with a glow in its corner: the story on one side, the facts on the other. */
export function Showcase ({ main, aside }: ShowcaseProps): JSX.Element {
  return (
    <article className='dk' style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', color: 'var(--ink)', background: 'var(--bg)', border: '1px solid var(--trait)', borderRadius: '32px', overflow: 'hidden' }}>
      <div aria-hidden='true' style={{ position: 'absolute', inset: '0', pointerEvents: 'none', background: 'radial-gradient(50% 70% at 12% 0%, rgba(255,107,43,.16), transparent 70%)' }} />
      <div className='prod-a' style={{ position: 'relative', flex: '1.2 1 460px', minWidth: '0', padding: '52px 52px 48px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {main}
      </div>
      <div className='prod-b' style={{ position: 'relative', flex: '1 1 340px', minWidth: '0', padding: '52px 48px', borderLeft: '1px solid var(--trait)', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '14px', background: 'radial-gradient(70% 70% at 80% 20%, rgba(255,107,43,.12), transparent 70%)' }}>
        {aside}
      </div>
    </article>
  )
}

export interface IconTileProps {
  icon: ReactNode
  title: ReactNode
  text: ReactNode
}

/** A bordered tile: an icon, a name, a line about it. */
export function IconTile ({ icon, title, text }: IconTileProps): JSX.Element {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '18px 22px', border: '1px solid var(--trait)', borderRadius: '16px', background: 'var(--bg)' }}>
      {icon}
      <div>
        <p className='m' style={{ margin: '0', fontSize: '14px' }}>{title}</p>
        <p style={{ margin: '2px 0 0', fontSize: '14px', color: 'var(--gres)' }}>{text}</p>
      </div>
    </div>
  )
}
