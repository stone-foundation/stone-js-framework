import { ElementType, JSX, ReactNode } from 'react'
import { RichText } from '../text/RichText'
import { Accent } from './Accent'

/**
 * Landing copy is set in lines and picked out in colour, so a catalog string for the landing page may carry two marks
 * more than `RichText` knows:
 *
 *   <accent>x</accent>   the ember colour
 *   <cmd>x</cmd>         a command or a name, in the code face
 *   <brd/>               a line break that only applies on a wide screen (`br-d`)
 *
 * Everything else (`<br/>`, `<code>`, `<strong>`, `<em>`, `<kbd>`, `<a href>`, `<link to>`) goes to `RichText`. A translator
 * gets a whole sentence, and is free to move the accent to another word.
 */
const MARKS = /(<accent>[\s\S]*?<\/accent>|<cmd>[\s\S]*?<\/cmd>|<brd\/>)/
const ACCENT = /^<accent>([\s\S]*)<\/accent>$/
const COMMAND = /^<cmd>([\s\S]*)<\/cmd>$/

export interface MarkedTextProps {
  /** The catalog string. */
  text: string
  /** How an internal `<link to>` is drawn. */
  link?: ElementType<{ to: string, children?: ReactNode }>
}

/** Renders a catalog string with the landing's marks. Pure: the string is the only input. */
export function MarkedText ({ text, link }: MarkedTextProps): JSX.Element {
  return (
    <>
      {text.split(MARKS).map((part, index) => {
        if (part === '') return null
        if (part === '<brd/>') return <br key={index} className='br-d' />
        const accent = ACCENT.exec(part)
        if (accent !== null) return <Accent key={index}><RichText text={accent[1]} link={link} /></Accent>
        const command = COMMAND.exec(part)
        if (command !== null) return <span key={index} className='m' style={{ color: 'var(--ink)' }}>{command[1]}</span>
        return <RichText key={index} text={part} link={link} />
      })}
    </>
  )
}
