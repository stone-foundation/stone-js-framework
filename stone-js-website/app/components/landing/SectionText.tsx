import { CSSProperties, JSX, ReactNode } from 'react'

export interface EyebrowProps {
  /** The section's number ("01"), in copper, before the line. */
  index?: string
  /** A glyph set before the line. */
  mark?: ReactNode
  children: ReactNode
}

/** The small line above a section's title. */
export function Eyebrow ({ index, mark, children }: EyebrowProps): JSX.Element {
  return (
    <p className='eb'>
      {index !== undefined && <span className='m' style={{ marginRight: '12px', color: 'var(--cuivret)' }}>{index}</span>}
      {mark !== undefined && <span style={{ fontSize: '15px', marginRight: '10px' }}>{mark}</span>}
      {children}
    </p>
  )
}

/** A fluid size: `clamp(min px, vw vw, max px)`. */
export type FluidSize = readonly [min: number, vw: number, max: number]

const clamp = ([min, vw, max]: FluidSize): string => `clamp(${min}px, ${vw}vw, ${max}px)`

export interface SectionTitleProps {
  /** The font size, when the title is not the stylesheet's. */
  size?: FluidSize
  /** Space above the title, in px. */
  gap?: number
  children: ReactNode
}

/** A section's title. */
export function SectionTitle ({ size, gap, children }: SectionTitleProps): JSX.Element {
  return <h2 className='h2b' style={{ ...(gap !== undefined ? { marginTop: `${gap}px` } : {}), fontSize: size === undefined ? undefined : clamp(size) }}>{children}</h2>
}

export interface LeadProps {
  /** Layout of the sentence in its container. */
  style?: CSSProperties
  children: ReactNode
}

/** The sentence under a section's title. */
export function Lead ({ style, children }: LeadProps): JSX.Element {
  return <p className='lead' style={style}>{children}</p>
}

export interface KickerProps {
  style?: CSSProperties
  children: ReactNode
}

/** A small label above a title or a figure. */
export function Kicker ({ style, children }: KickerProps): JSX.Element {
  return <p className='law' style={style}>{children}</p>
}

export interface StatementProps {
  /** A quotation is a `blockquote`, a rallying line a `p`. */
  as: 'blockquote' | 'p'
  size: FluidSize
  /** Line height. */
  leading: number
  /** Space above, in px. */
  gap: number
  children: ReactNode
}

/** A line set large, in capitals, in the display face. */
export function Statement ({ as: Tag, size, leading, gap, children }: StatementProps): JSX.Element {
  return (
    <Tag className='d' style={{ margin: `${gap}px 0 0`, fontSize: clamp(size), lineHeight: String(leading), fontWeight: '600', letterSpacing: '.02em', textTransform: 'uppercase' }}>
      {children}
    </Tag>
  )
}

export interface NoteProps {
  /** Space above, in px. */
  gap?: number
  children: ReactNode
}

/** A line of fine print in the mono face. */
export function Note ({ gap, children }: NoteProps): JSX.Element {
  return <p className='m' style={{ margin: gap === undefined ? '0' : `${gap}px 0 0`, fontSize: '13px', color: 'var(--gres)' }}>{children}</p>
}

export interface TextLinkProps {
  href: string
  /** Set larger and bolder, as a section's own call to action. */
  prominent?: boolean
  children: ReactNode
}

/** A link in the warm text colour. */
export function TextLink ({ href, prominent = false, children }: TextLinkProps): JSX.Element {
  return <a href={href} style={prominent ? { color: 'var(--braiset)', fontSize: '15px', fontWeight: '600' } : { color: 'var(--braiset)' }}>{children}</a>
}

/** A short mono caption beside an action: an address, a version. */
export function MonoLabel ({ children }: { children: ReactNode }): JSX.Element {
  return <span className='m' style={{ fontSize: '13px', color: 'var(--gres)' }}>{children}</span>
}

export interface RemarkProps {
  /** The widest a line gets, in px. */
  width: number
  children: ReactNode
}

/** A sentence that goes with an action, in the muted colour. */
export function Remark ({ width, children }: RemarkProps): JSX.Element {
  return <p style={{ margin: '0', maxWidth: `${width}px`, fontSize: '15px', color: 'var(--gres)' }}>{children}</p>
}

export interface FormulaProps {
  application: ReactNode
  domain: ReactNode
  context: ReactNode
  resolution: ReactNode
}

const term = (word: ReactNode): JSX.Element => <span style={{ color: 'var(--braiset)' }}>{word}</span>

/** The act as an equation in a rounded pill: Application = Domain × Context → Resolution. */
export function Formula ({ application, domain, context, resolution }: FormulaProps): JSX.Element {
  return (
    <p className='m' style={{ margin: '44px 0 0', display: 'inline-block', padding: '12px 22px', border: '1px solid var(--trait)', borderRadius: '999px', background: 'color-mix(in srgb, var(--fonte) 80%, transparent)', fontSize: '14px', color: 'var(--ink)' }}>
      {application}
      {' '}
      =
      {' '}
      {term(domain)}
      {' '}
      ×
      {' '}
      {term(context)}
      {' '}
      →
      {' '}
      {term(resolution)}
    </p>
  )
}
