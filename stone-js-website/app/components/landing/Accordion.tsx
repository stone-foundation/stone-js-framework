import { CSSProperties, JSX, ReactNode, useState } from 'react'

export interface AccordionItem {
  question: ReactNode
  answer: ReactNode
}

export interface AccordionProps {
  items: readonly AccordionItem[]
  /** The item open to begin with, by position. `-1` for none. */
  initial?: number
  /** The prefix of the ids that tie each button to its answer: `<prefix>-q-0`, `<prefix>-a-0`. */
  idPrefix: string
  /** Layout of the list in its container. */
  style?: CSSProperties
}

/**
 * Questions that open onto their answers, one at a time: opening one closes the other, and the open one closes again
 * when pressed. The open item is the component's own interface state. Each question is a real button, so the
 * keyboard (Tab, Enter, Space) works as it does anywhere.
 */
export function Accordion ({ items, initial = 0, idPrefix, style }: AccordionProps): JSX.Element {
  const [open, setOpen] = useState(initial)
  return (
    <div style={style}>
      {items.map((item, index) => {
        const isOpen = open === index
        return (
          <div key={index}>
            <button
              id={`${idPrefix}-q-${index}`}
              className='faq-b'
              type='button'
              aria-expanded={isOpen}
              aria-controls={`${idPrefix}-a-${index}`}
              onClick={() => setOpen(isOpen ? -1 : index)}
            >
              <span>{item.question}</span>
              <span className='m' aria-hidden='true' style={{ flex: '0 0 auto', fontSize: '22px', color: 'var(--braise)' }}>
                {isOpen ? '\u2212' : '+'}
              </span>
            </button>
            <p id={`${idPrefix}-a-${index}`} className='faq-p' hidden={!isOpen}>{item.answer}</p>
          </div>
        )
      })}
    </div>
  )
}
