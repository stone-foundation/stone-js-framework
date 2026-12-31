import { CSSProperties, JSX, ReactNode } from 'react'

/** A section is obsidian (`dk`) or paper (`lt`); the sections of the landing page alternate. */
export type SectionTone = 'dk' | 'lt'

export interface SectionProps {
  id?: string
  tone: SectionTone
  /** Vertical padding in design pixels, scaled by the page's `--k`: one number for both sides, or `[top, bottom]`. */
  pad: number | [number, number]
  /** The section positions its decorative layers and clips what overflows. */
  layered?: boolean
  /** A line along the top edge. */
  border?: boolean
  background?: string
  align?: 'center'
  children: ReactNode
}

const scaled = (px: number): string => px === 0 ? '0' : `calc(${px}px * var(--k))`

/** One band of the landing page: a tone, a rhythm of padding, and optionally layers behind its content. */
export function Section ({ id, tone, pad, layered = false, border = false, background, align, children }: SectionProps): JSX.Element {
  const padding = typeof pad === 'number' ? `${scaled(pad)} 0` : `${scaled(pad[0])} 0 ${scaled(pad[1])}`
  const style: CSSProperties = {
    ...(layered ? { position: 'relative', overflow: 'hidden' } : {}),
    padding,
    ...(border ? { borderTop: '1px solid var(--trait)' } : {}),
    ...(background !== undefined ? { background } : {}),
    ...(align !== undefined ? { textAlign: align } : {})
  }
  return <section id={id} className={`sec ${tone}`} style={style}>{children}</section>
}

export interface ContainerProps {
  /** The widest the content gets, in px. */
  width?: number
  /** Sits above the section's layers. */
  relative?: boolean
  /** Centres the text. */
  centered?: boolean
  /** When given, the container lays its children out as a wrapping flex row with this gap. */
  gap?: string
  /** The cross-axis alignment of that row. */
  align?: 'center' | 'flex-end'
  children: ReactNode
}

/** The centred column a section's content sits in. */
export function Container ({ width = 1200, relative = false, centered = false, gap, align, children }: ContainerProps): JSX.Element {
  const style: CSSProperties = {
    ...(relative ? { position: 'relative' } : {}),
    maxWidth: `${width}px`,
    margin: '0 auto',
    padding: '0 var(--gx)',
    ...(centered ? { textAlign: 'center' } : {}),
    ...(gap !== undefined ? { display: 'flex', flexWrap: 'wrap', ...(align !== undefined ? { alignItems: align } : {}), gap } : {})
  }
  return <div style={style}>{children}</div>
}

export interface ColumnProps {
  /** The flex basis, in px. */
  basis: number
  /** How much of the free space it takes, relative to its siblings. */
  grow?: number
  children: ReactNode
}

/** A column of a flex row: it wraps below its basis. */
export function Column ({ basis, grow = 1, children }: ColumnProps): JSX.Element {
  return <div style={{ flex: `${grow} 1 ${basis}px`, minWidth: '0' }}>{children}</div>
}

export interface LayerProps {
  className?: string
  /** Decorative: hidden from assistive technology. */
  decorative?: boolean
  /** Where and how it paints, over the base of an absolutely positioned layer. */
  style: CSSProperties
  children?: ReactNode
}

/** A layer behind a section's content: a glow, a pattern, a drift of specks. Positioned absolutely. */
export function Layer ({ className, decorative = true, style, children }: LayerProps): JSX.Element {
  return <div className={className} aria-hidden={decorative ? 'true' : undefined} style={{ position: 'absolute', ...style }}>{children}</div>
}

/** A block that keeps its text to a readable measure. */
export function Measure ({ width, children }: { width: number, children: ReactNode }): JSX.Element {
  return <div style={{ maxWidth: `${width}px` }}>{children}</div>
}
