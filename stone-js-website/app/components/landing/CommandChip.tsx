import { CSSProperties, JSX } from 'react'

export interface CommandChipProps {
  command: string
  /** `inline` sits in a line of the page, `feature` stands on its own under a call to action. */
  size: 'inline' | 'feature'
}

const STYLES: Record<CommandChipProps['size'], CSSProperties> = {
  inline: { margin: '0', padding: '14px 24px', border: '1px solid var(--trait)', borderRadius: '14px', background: 'var(--fonte)', fontSize: '16px' },
  feature: { margin: '18px auto 0', display: 'inline-block', padding: '16px 28px', border: '1px solid var(--trait)', borderRadius: '14px', background: 'var(--bg)', fontSize: '18px' }
}

/** A shell command, shown after its prompt. */
export function CommandChip ({ command, size }: CommandChipProps): JSX.Element {
  return (
    <p className='m' style={STYLES[size]}>
      <span style={{ color: 'var(--braise)' }}>$</span>
      {' '}
      {command}
    </p>
  )
}
