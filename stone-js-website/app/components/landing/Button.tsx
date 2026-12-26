import { CSSProperties, JSX, ReactNode } from 'react'

export interface ButtonProps {
  href: string
  variant: 'primary' | 'ghost'
  /** Opens in a new tab. */
  external?: boolean
  /** Sizing of the button where it sits (a header's button is smaller than a hero's). */
  style?: CSSProperties
  children: ReactNode
}

/** A call to action: a link that looks like a button. */
export function Button ({ href, variant, external = false, style, children }: ButtonProps): JSX.Element {
  const className = `lp-btn ${variant === 'primary' ? 'pri' : 'gho'}`
  // `noopener` alone is what the page has always shipped (every browser that matters implies it for `_blank`), kept so the markup is unchanged
  // eslint-disable-next-line react/jsx-no-target-blank
  return external ? <a className={className} href={href} target='_blank' rel='noopener' style={style}>{children}</a> : <a className={className} href={href} style={style}>{children}</a>
}

export interface ActionRowProps {
  /** Space above, in px. */
  gap?: number
  /** The space between the actions, as a CSS gap. */
  between?: string
  alignItems?: 'center'
  justify?: 'center'
  children: ReactNode
}

/** A wrapping row of actions. */
export function ActionRow ({ gap, between = '14px', alignItems, justify, children }: ActionRowProps): JSX.Element {
  return (
    <div style={{
      ...(gap !== undefined ? { marginTop: `${gap}px` } : {}),
      display: 'flex',
      flexWrap: 'wrap',
      ...(alignItems !== undefined ? { alignItems } : {}),
      ...(justify !== undefined ? { justifyContent: justify } : {}),
      gap: between
    }}
    >
      {children}
    </div>
  )
}
