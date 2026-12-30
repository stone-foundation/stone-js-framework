import { JSX, useEffect, useId, useRef, useState } from 'react'
import { copyText } from '../../lib/clipboard'
import { imperativeChosen } from '../../lib/paradigm'
import { CheckIcon, CopyIcon } from '../icons/Icons'

/** The words of a prompt block's controls. */
export interface PromptLabels {
  /** What the block is called, above its title. */
  kind: string
  /** The two paradigms, named in the bar when the text reads differently in each. */
  declarative: string
  imperative: string
  copy: string
  copied: string
  /** Said to a screen reader once the text is on the clipboard. */
  copiedStatus: string
  /** Shown when the browser refuses the clipboard. */
  failedStatus: string
  /** One line under the text: nothing here runs anything. */
  note: string
}

export interface PromptProps {
  title: string
  /** One line: what the prompt does. */
  summary: string
  /** The text a visitor copies, for the decorators paradigm (or for both when `imperative` is left out). */
  declarative: string
  /** The text for the `define*` paradigm, when it differs. */
  imperative?: string
  labels: PromptLabels
}

type State = 'idle' | 'copied' | 'failed'

/** A word that carries a hyphen, an @ or a slash (a flag, a package, a path), and a short `command`, are kept whole on a line; a very long one may still wrap. */
const KEEP_WHOLE = /[-@/]/
const MAX_WHOLE = 30

/** A piece of a line: text that flows, or text kept whole. */
type Piece = { whole: boolean, text: string }

/** Cut a line into what must not be cut and what may flow, merging neighbours of the same kind so the markup stays small. */
function pieces (line: string): Piece[] {
  const cut = line.split(/(`[^`]+`)/).flatMap((chunk) => (
    chunk.startsWith('`') && chunk.length <= MAX_WHOLE
      ? [{ whole: true, text: chunk }]
      : chunk.split(/(\s+)/).map((part) => ({ whole: KEEP_WHOLE.test(part) && part.length <= MAX_WHOLE, text: part }))
  ))
  return cut.reduce<Piece[]>((merged, piece) => {
    const last = merged[merged.length - 1]
    if (last !== undefined && !last.whole && !piece.whole) last.text += piece.text
    else merged.push({ ...piece })
    return merged
  }, [])
}

/** One line of a prompt. */
function Line ({ text }: { text: string }): JSX.Element {
  return <>{pieces(text).map((piece, i) => (piece.whole ? <span key={i} className='nb'>{piece.text}</span> : piece.text))}</>
}

/** The text of a prompt, one block per line so a line that wraps is told from a new one. */
function Lines ({ text }: { text: string }): JSX.Element {
  return (
    <>
      {text.split('\n').map((line, i) => <span key={i} className='prompt-line'><Line text={line} />{'\n'}</span>)}
    </>
  )
}

/**
 * A prompt to copy into an AI assistant: its title, what it does, then the whole text in a readable area and a button that
 * copies it. The text is visible before anything is copied, and nothing here runs anything. When the prompt reads differently
 * in the two paradigms both texts are in the page and the paradigm switch reveals one (the same mechanism as every code
 * block), and the button copies the one that is shown.
 */
export function Prompt ({ title, summary, declarative, imperative, labels }: PromptProps): JSX.Element {
  const titleId = useId()
  const [state, setState] = useState<State>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const split = imperative !== undefined && imperative !== declarative

  const copy = (): void => {
    const text = split && imperativeChosen() ? imperative : declarative
    void copyText(text).then((ok) => {
      setState(ok ? 'copied' : 'failed')
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setState('idle'), 2400)
    })
  }

  return (
    <div className='prompt' role='group' aria-labelledby={titleId}>
      <div className='prompt-head'>
        <p className='prompt-kind'>
          <span>{labels.kind}</span>
          {split && <span className='code-para'><span className='cp cp-decl'>{labels.declarative}</span><span className='cp cp-imp'>{labels.imperative}</span></span>}
        </p>
        <p className='prompt-title' id={titleId}>{title}</p>
        <p className='prompt-summary'>{summary}</p>
      </div>
      {split
        ? (
          <>
            <div className='p-decl'><pre className='prompt-text'><Lines text={declarative} /></pre></div>
            <div className='p-imp'><pre className='prompt-text'><Lines text={imperative} /></pre></div>
          </>
          )
        : <pre className='prompt-text'><Lines text={declarative} /></pre>}
      <div className='prompt-foot'>
        <button type='button' className='prompt-copy' data-state={state} onClick={copy}>
          {state === 'copied' ? <><CheckIcon />{labels.copied}</> : <><CopyIcon />{labels.copy}</>}
        </button>
        <p className='prompt-note'>{labels.note}</p>
        <span className={state === 'failed' ? 'prompt-failed' : 'sr-live'} role='status' aria-live='polite'>
          {state === 'copied' ? labels.copiedStatus : state === 'failed' ? labels.failedStatus : ''}
        </span>
      </div>
    </div>
  )
}
